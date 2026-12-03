import { type AssertDoc, type DocFits, renderDoc, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { businessDateOf } from '@utils/business-date.util';
import { container } from 'tsyringe';
import { z } from 'zod';
import { PAYSLIP_SERVICE_TOKEN } from '../constants/di';
import { recordIdParamSchema } from '../contracts/hr-records.contract';
import { type TMyPayslip, payslipZipQuerySchema } from '../contracts/payslip.contract';
import { myPayslipSchema, payslipDownloadSchema, payslipQueuedSchema } from '../contracts/payslip-response.contract';
import type { PayslipService } from '../services/payslip.service';
import { HrNotFoundError } from '../errors/hr.errors';
import { hrContext } from './hr-context';

/** `/docs` must match what the payslip service returns. */
export type TPayslipDocs = [
	AssertDoc<DocFits<TMyPayslip, typeof myPayslipSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<PayslipService['download']>>, typeof payslipDownloadSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<PayslipService['regenerate']>>, typeof payslipQueuedSchema>>,
];

/** The payslip (salary record) id of the self-service download. */
const myPayslipParamsSchema = z.object({ id: z.uuid().describe('Salary record id from the payslip list') });

/**
 * Payslips on the Payroll page (ERP-0122, grill-me Q35/Q37). Downloading one
 * or all (ZIP) needs `payroll:read`; regenerating a failed PDF
 * `payroll:update`. Only employees the caller sees (ERP-0034 scope).
 */
export class PayslipController {
	static plugin() {
		const service = container.resolve(PAYSLIP_SERVICE_TOKEN);
		const context = hrContext();
		const id = (params: unknown) => recordIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'hr-payslips', prefix: '/human-resources/salary-records', tags: ['Human Resource'], guards: 'erp' })
			.get(
				'/payslips.zip',
				async ({ query, erp }) => {
					const { period } = payslipZipQuerySchema.parse(query);
					const ctx = await context(erp);
					const bytes = await service.zip(ctx.scope, period, ctx.actorUserId);
					const [year = '', month = '', day = ''] = businessDateOf().split('-');
					const fileName = `slip_gaji_${period.replace('-', '_')}_${day}_${month}_${year}.zip`;
					return new Response(new Blob([bytes as BlobPart]), {
						headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${fileName}"` },
					});
				},
				{
					erp: { permission: ['payroll:read'] },
					detail: routeDoc({
						summary: 'Download all payslips of a month as a ZIP',
						description:
							'Every ready payslip PDF of the approved summaries of the month, for the employees the caller sees, in one ZIP (`slip_gaji_<period>_<dd>_<mm>_<yyyy>.zip`). Payslips still rendering are left out. Each file read is logged against the document.',
						permission: ['payroll:read'],
						query: payslipZipQuerySchema,
						response: { raw: { status: 200, description: 'The ZIP of payslip PDFs', contentType: 'application/zip' } },
						errors: { 409: 'No payslip of the period is ready yet (`hr.payslip.notReady`)' },
					}),
				},
			)
			.get(
				'/:id/payslip',
				async ({ params, erp }) => {
					const ctx = await context(erp);
					return ok(await service.download(ctx.scope, id(params), ctx.actorUserId));
				},
				{
					erp: { permission: ['payroll:read'] },
					detail: routeDoc({
						summary: 'Get the download link of a payslip',
						description: 'A short-lived signed URL of the PDF of one approved salary record, for an employee the caller sees. The access is logged against the payslip document.',
						permission: ['payroll:read'],
						params: recordIdParamSchema,
						response: payslipDownloadSchema,
						errors: {
							404: 'The salary record does not exist or its employee is not visible to the caller (`hr.notFound.salary`)',
							409: 'The payslip PDF is not ready yet (`hr.payslip.notReady`)',
						},
					}),
				},
			)
			.post(
				'/:id/payslip/regenerate',
				async ({ params, erp }) => ok(await service.regenerate((await context(erp)).scope, id(params))),
				{
					erp: { permission: ['payroll:update'] },
					detail: routeDoc({
						summary: 'Queue the payslip PDF again',
						description:
							'Runs the render job again for an approved salary record (after a failed render). Approved records never change, so this only retries the PDF; a payslip that already has its file is left alone. The response only confirms the job was queued.',
						permission: ['payroll:update'],
						params: recordIdParamSchema,
						response: payslipQueuedSchema,
						errors: {
							404: 'The salary record does not exist or its employee is not visible to the caller (`hr.notFound.salary`)',
							422: 'The salary record is still a draft (`hr.payslip.notApproved`)',
						},
					}),
				},
			);
	}
}

/**
 * The signed-in user's own payslips (`/users/me/payslips`, ERP-0122, grill-me
 * Q35). Session only: the employee is resolved from the session's user, so
 * nobody can read another person's payslip; anything else answers 404.
 */
export class MyPayslipController {
	static plugin() {
		const service = container.resolve(PAYSLIP_SERVICE_TOKEN);
		return domainPlugin({ name: 'hr-my-payslips', prefix: '/users/me/payslips', tags: ['Human Resource'], guards: 'session' })
			.get('', async ({ erp }) => ok(await service.mine(erp.session.user.id)), {
				erpSession: { session: true },
				detail: routeDoc({
					summary: 'List my payslips',
					description:
						'The approved payslips of the employee linked to the signed-in user, newest period first; an empty list when the user is not an employee. Self-service: any signed-in user, nothing else is needed.',
					response: myPayslipSchema.array(),
				}),
			})
			.get(
				'/:id/download',
				async ({ params, erp }) => {
					const parsed = myPayslipParamsSchema.safeParse(params);
					if (!parsed.success) throw new HrNotFoundError('salary');
					return ok(await service.downloadMine(erp.session.user.id, parsed.data.id));
				},
				{
					erpSession: { session: true },
					detail: routeDoc({
						summary: 'Get the download link of my payslip',
						description:
							'A short-lived signed URL of the PDF of one of the caller’s own approved payslips. The employee is resolved from the session, so another person’s payslip is indistinguishable from a missing one.',
						params: myPayslipParamsSchema,
						response: payslipDownloadSchema,
						errors: {
							404: 'Not a payslip of the caller, not approved, or the id is not a uuid (`hr.notFound.salary`)',
							409: 'The payslip PDF is not ready yet (`hr.payslip.notReady`)',
						},
					}),
				},
			);
	}
}

/**
 * Public render data of the payslip print view
 * (`/human-resources/public/v1/render/payslips/:id?token=…`, ERP-0122). The
 * short-lived render token is the only credential.
 */
export class PayslipRenderController {
	static plugin(prefix = '/human-resources/public/v1/render/payslips') {
		const service = container.resolve(PAYSLIP_SERVICE_TOKEN);
		return domainPlugin({ name: `payslip-render:${prefix}`, prefix, tags: ['Human Resource'] }).get(
			'/:id',
			async ({ params, query }) => {
				const { id } = z.object({ id: z.uuid() }).parse(params);
				const { token } = z.object({ token: z.string().min(1).max(200) }).parse(query);
				const data = await service.renderData(id, token);
				if (!data) throw new HrNotFoundError('document');
				return ok(data);
			},
			{
				detail: renderDoc(
					'Payslip data for the print view (render token, no session); 404 for a missing, wrong or expired token',
					{
						document: 'id, code, title of the payslip document',
						record:
							'Salary record: period, base salary, allowances, overtime pay, bonus, deductions (total and the four attendance deductions), absent days, unpaid leave days, late count, overtime hours, net pay (IDR minor units), notes, approval time and approver name',
						employee: 'employeeCode, fullName, employmentType',
						'payee?': 'Bank, account number masked to its last four digits, and holder (null when the employee has no bank account)',
						profile: 'Company profile: name, address, contacts, logo, tax id',
					},
					undefined,
					'Read the payslip data of the print view',
				),
			},
		);
	}
}
