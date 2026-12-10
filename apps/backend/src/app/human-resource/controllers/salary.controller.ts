import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { container } from 'tsyringe';
import { SALARY_SERVICE_TOKEN } from '../constants/di';
import { recordIdParamSchema, salaryBodySchema, salaryPeriodQuerySchema } from '../contracts/hr-records.contract';
import type { TEmployeeSalaryRecordSelect } from '@drizzle/schemas/human-resource.schema';
import { fileOf, type TImportResult, xlsxResponse } from '@shared/import';
import { removedSchema } from '../contracts/removed-response.contract';
import { salaryImportResultSchema, salaryMonthSchema, salaryRecordSchema } from '../contracts/salary-response.contract';
import type { TSalaryPeriod } from '../services/salary.service';
import { hrContext } from './hr-context';

/** `/docs` must match what the salary service returns. */
export type TSalaryDocs = [
	AssertDoc<DocFits<TSalaryPeriod, typeof salaryMonthSchema>>,
	AssertDoc<DocFits<TEmployeeSalaryRecordSelect, typeof salaryRecordSchema>>,
	AssertDoc<DocFits<TImportResult, typeof salaryImportResultSchema>>,
];

/**
 * Monthly salary summary (`/hr/salary`, M08; decision of 2026-11-07): HR or
 * finance enter, generate or import drafts (`payroll:create|update`), the
 * owner approves and locks the month (`payroll:approve`). Only employees
 * the caller sees (ERP-0034 scope).
 */
export class SalaryController {
	static plugin() {
		const service = container.resolve(SALARY_SERVICE_TOKEN);
		const context = hrContext();
		const period = (query: unknown) => salaryPeriodQuerySchema.parse(query).period;
		const id = (params: unknown) => recordIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'hr-salary', prefix: '/human-resources/salary-records', tags: ['Human Resource'], guards: 'erp' })
			.get('', async ({ query, erp }) => ok(await service.period((await context(erp)).scope, period(query))), {
				erp: { permission: ['payroll:read'] },
				detail: routeDoc({
					summary: 'Show the salary summaries of a month',
					description:
						'Every salary summary of the month for the employees the caller sees, with the totals and the month `state` (`empty`, `draft` while something is to approve, `approved` when all are locked). Overtime hours are the stored hours once the attendance step ran, otherwise the live approved hours.',
					permission: ['payroll:read'],
					query: salaryPeriodQuerySchema,
					response: salaryMonthSchema,
				}),
			})
			.put(
				'',
				async ({ body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.save(ctx.scope, ctx.actorUserId, salaryBodySchema.parse(body)));
				},
				{
					erp: { permission: ['payroll:update'] },
					detail: routeDoc({
						summary: 'Save the draft salary summary of an employee',
						description:
							'Inserts or replaces the employee’s draft of the month. `deductions` here are the OTHER deductions: the four attendance deductions are added to the stored total. Net pay, PPh 21 and BPJS are computed (statutory amounts only when switched on in the payroll settings). A negative net pay is refused.',
						permission: ['payroll:update'],
						body: salaryBodySchema,
						response: salaryRecordSchema,
						errors: {
							404: 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)',
							409: 'The month is already approved for this employee (`hr.salary.locked`)',
							422: 'Deductions exceed the pay (`hr.salary.netNegative`), or a PPh 21 / BPJS table or the JP wage cap is missing (`hr.payroll.*`)',
						},
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp }) => {
					await service.remove((await context(erp)).scope, id(params));
					return ok({ removed: true });
				},
				{
					erp: { permission: ['payroll:update'] },
					detail: routeDoc({
						summary: 'Remove a draft salary summary',
						description: 'Removes a draft summary. An approved summary is locked and cannot be removed.',
						permission: ['payroll:update'],
						params: recordIdParamSchema,
						response: removedSchema,
						errors: {
							404: 'The summary does not exist or its employee is not visible to the caller (`hr.notFound.salary`)',
							409: 'The summary is approved (`hr.salary.locked`)',
						},
					}),
				},
			)
			.post(
				'/generate',
				async ({ query, erp }) => {
					const ctx = await context(erp);
					return ok(await service.generate(ctx.scope, ctx.actorUserId, period(query)));
				},
				{
					erp: { permission: ['payroll:create'] },
					detail: routeDoc({
						summary: 'Generate the draft summaries of a month',
						description:
							'Drafts a summary for every visible employee who worked in the month and has none yet (freelance employees are skipped: they are paid per day or per job). Base salary and allowances come from the salary period in force, otherwise last month’s summary, otherwise 0; attendance deductions and overtime pay are included when set up. Existing summaries are kept, so a rerun writes nothing new.',
						permission: ['payroll:create'],
						query: salaryPeriodQuerySchema,
						response: salaryMonthSchema,
						errors: { 422: 'A generated draft would have a negative net pay (`hr.salary.netNegative`), or a PPh 21 / BPJS table or the JP wage cap is missing (`hr.payroll.*`)' },
					}),
				},
			)
			.get('/template', async () => xlsxResponse(await service.template(), 'template-gaji.xlsx'), {
				erp: { permission: ['payroll:read'] },
				detail: routeDoc({
					summary: 'Download the salary import template',
					description: 'An `.xlsx` with the columns `kode_karyawan`, `gaji_pokok`, `tunjangan`, `lembur`, `bonus`, `potongan`, `catatan` and one example row. Amounts are typed in rupiah.',
					permission: ['payroll:read'],
					response: { raw: { status: 200, description: 'The template workbook', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } },
				}),
			})
			.post(
				'/import',
				async ({ query, body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.import(ctx.scope, ctx.actorUserId, period(query), fileOf(body)));
				},
				{
					erp: { permission: ['payroll:create'] },
					detail: routeDoc({
						summary: 'Import salary summaries from a sheet',
						description:
							'Reads the filled template (`.xlsx` or `.csv`, at most 2 MB and 2000 rows) and saves every row as a draft of the month, or none: when any row is wrong the response is a 200 with `imported: 0` and the `errors` list. The sheet’s `potongan` is the whole deduction (no attendance split). Rows of employees whose month is already approved are errors (`salaryLocked`).',
						permission: ['payroll:create'],
						query: salaryPeriodQuerySchema,
						upload: { field: 'file', description: 'The filled template (`.xlsx` or `.csv`)' },
						response: salaryImportResultSchema,
						errors: { 422: 'The file is not `.xlsx`/`.csv`, is empty, over 2 MB or over 2000 rows (`import.*`)' },
					}),
				},
			)
			.post(
				'/recalculate',
				async ({ query, erp }) => ok(await service.recalculate((await context(erp)).scope, period(query))),
				{
					erp: { permission: ['payroll:calculate'] },
					detail: routeDoc({
						summary: 'Recalculate PPh 21 and BPJS of a month',
						description:
							'Recomputes net pay, PPh 21 and BPJS on every visible draft of the month with the tables and settings in force (run it after a table or setting change). Approved summaries are untouched. The amounts entered by HR are kept.',
						permission: ['payroll:calculate'],
						query: salaryPeriodQuerySchema,
						response: salaryMonthSchema,
						errors: { 422: 'A draft would have a negative net pay (`hr.salary.netNegative`), or a PPh 21 / BPJS table or the JP wage cap is missing (`hr.payroll.*`)' },
					}),
				},
			)
			.post(
				'/attendance',
				async ({ query, erp }) => ok(await service.applyAttendance((await context(erp)).scope, period(query))),
				{
					erp: { permission: ['payroll:calculate'] },
					detail: routeDoc({
						summary: 'Apply attendance to the draft summaries of a month',
						description:
							'Recomputes, on every visible draft, the attendance deductions (absence, unpaid leave, lateness, pro rata), the working, absent, late and field day counts and (when switched on) the overtime pay from the schedule, attendance and approved overtime. Other deductions HR entered are kept; PPh 21 and BPJS follow. Which deductions apply is set in the payroll deduction settings.',
						permission: ['payroll:calculate'],
						query: salaryPeriodQuerySchema,
						response: salaryMonthSchema,
						errors: { 422: 'A draft would have a negative net pay (`hr.salary.netNegative`), or a PPh 21 / BPJS table or the JP wage cap is missing (`hr.payroll.*`)' },
					}),
				},
			)
			.get(
				'/bp21.xml',
				async ({ query, erp }) => {
					const month = period(query);
					return new Response(await service.bp21Xml((await context(erp)).scope, month), {
						headers: {
							'content-type': 'application/xml; charset=utf-8',
							'content-disposition': `attachment; filename="coretax-bp21-${month}.xml"`,
						},
					});
				},
				{
					erp: { permission: ['payroll:export'] },
					detail: routeDoc({
						summary: 'Export the Coretax BP21 XML of a month',
						description:
							'The monthly BP21 withholding file of the approved summaries with PPh 21 (the Coretax format is unverified, ERP-0138). Every employee needs a NIK or NPWP.',
						permission: ['payroll:export'],
						query: salaryPeriodQuerySchema,
						response: { raw: { status: 200, description: 'The BP21 XML file (attachment `coretax-bp21-<period>.xml`)', contentType: 'application/xml' } },
						errors: {
							422: 'No approved record has PPh 21, an employee has no NIK or NPWP, or the last tax month (annual slip) is in the period (`hr.payroll.bp21NothingToExport`, `bp21IdentityMissing`, `bp21AnnualUnsupported`)',
						},
					}),
				},
			)
			.post(
				'/approve',
				async ({ query, erp }) => {
					const ctx = await context(erp);
					return ok(await service.approve(ctx.scope, ctx.actorUserId, period(query)));
				},
				{
					erp: { permission: ['payroll:approve'] },
					detail: routeDoc({
						summary: 'Approve and lock a month',
						description:
							'The owner locks the month. In one transaction every visible draft is recalculated with the tables in force, set to `approved`, and the payroll journal is posted and stamped on the records. Afterwards one payslip PDF per record is queued (a queue failure never fails the approval). Approved summaries can no longer be edited or removed.',
						permission: ['payroll:approve'],
						query: salaryPeriodQuerySchema,
						response: salaryMonthSchema,
						errors: {
							422: 'The month has no draft to approve (`hr.salary.nothingToApprove`), a draft would have a negative net pay, or a PPh 21 / BPJS table or the JP wage cap is missing (`hr.payroll.*`)',
						},
					}),
				},
			);
	}
}
