import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { parseRoleList } from '@ims-erp/common';
import { container } from 'tsyringe';
import { WORK_REPORT_SERVICE_TOKEN } from '../constants/di';
import { recordIdParamSchema } from '../contracts/hr-records.contract';
import { workReportPeriodQuerySchema, workReportRecapQuerySchema, workReportReviewSchema } from '../contracts/work-report.contract';
import { workReportPeriodSchema, workReportRecapRowSchema } from '../contracts/work-report-response.contract';
import type { TWorkReportPeriod, TWorkReportRecapRow } from '../services/work-report.service';
import { hrContext } from './hr-context';

/** `/docs` must match what the work report service returns. */
export type TWorkReportDocs = [
	AssertDoc<DocFits<TWorkReportRecapRow, typeof workReportRecapRowSchema>>,
	AssertDoc<DocFits<TWorkReportPeriod, typeof workReportPeriodSchema>>,
];

/**
 * Daily work reports, HR and owner side (`/human-resources/work-reports`,
 * B-44): who filed and who did not, one employee's weekly or monthly report
 * (screen and PDF), and the owner's 1 to 5 scores (LK-5: the service refuses
 * anyone but the owner). Reads need `employee:read`; only employees the caller
 * sees (ERP-0034 scope).
 */
export class WorkReportController {
	static plugin() {
		const service = container.resolve(WORK_REPORT_SERVICE_TOKEN);
		const context = hrContext();
		const id = (params: unknown) => recordIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'hr-work-reports', prefix: '/human-resources/work-reports', tags: ['Human Resource'], guards: 'erp' })
			.get(
				'',
				async ({ query, erp }) => {
					const { from, to } = workReportRecapQuerySchema.parse(query);
					return ok(await service.recap((await context(erp)).scope, from, to));
				},
				{
					erp: { permission: ['employee:read'] },
					detail: routeDoc({
						summary: 'Recap the daily reports of a period',
						description:
							'Per active employee the caller sees: how many daily reports were filed, how many of them late, and the working days with no report (days on approved leave are not counted missing). The period is at most 62 days.',
						permission: ['employee:read'],
						query: workReportRecapQuerySchema,
						response: workReportRecapRowSchema.array(),
					}),
				},
			)
			.get(
				'/employees/:id',
				async ({ params, query, erp }) => {
					const { periodType, date } = workReportPeriodQuerySchema.parse(query);
					return ok(await service.employeePeriod((await context(erp)).scope, id(params), periodType, date));
				},
				{
					erp: { permission: ['employee:read'] },
					detail: routeDoc({
						summary: 'Show the weekly or monthly report of an employee',
						description:
							'The week or month containing `date`: figures computed on the spot (reports filed, hours, attendance, leave, overtime, tasks done), every working day with its daily report and photos, and the stored summary and owner’s scores. Photo `url`s are short-lived links.',
						permission: ['employee:read'],
						params: recordIdParamSchema,
						query: workReportPeriodQuerySchema,
						response: workReportPeriodSchema,
						errors: { 404: 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)' },
					}),
				},
			)
			.put(
				'/employees/:id/review',
				async ({ params, body, erp }) =>
					ok(
						await service.review(
							(await context(erp)).scope,
							{ userId: erp.session.user.id, roles: parseRoleList(erp.member.role) },
							id(params),
							workReportReviewSchema.parse(body),
						),
					),
				{
					erp: { permission: ['employee:read'] },
					detail: routeDoc({
						summary: 'Score the weekly or monthly report of an employee',
						description:
							'The owner scores the period containing `date` from 1 to 5 on attendance, timeliness, quality and completeness, with a comment. Saving again replaces the scores. The permission is only the read grant: the service refuses everyone but the owner.',
						permission: ['employee:read'],
						params: recordIdParamSchema,
						body: workReportReviewSchema,
						response: workReportPeriodSchema,
						errors: {
							403: 'The caller is not the owner (`hr.workReport.reviewForbidden`)',
							404: 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)',
						},
					}),
				},
			);
	}
}
