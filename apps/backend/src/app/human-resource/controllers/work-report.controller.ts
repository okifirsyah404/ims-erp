import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { parseRoleList } from '@ims-erp/common';
import { container } from 'tsyringe';
import { WORK_REPORT_SERVICE_TOKEN } from '../constants/di';
import { recordIdParamSchema } from '../contracts/hr-records.contract';
import { workReportPeriodQuerySchema, workReportRecapQuerySchema, workReportReviewSchema } from '../contracts/work-report.contract';
import { hrContext } from './hr-context';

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
				{ erp: { permission: ['employee:read'] }, detail: { description: 'Filed and missing daily reports per employee in a period' } },
			)
			.get(
				'/employees/:id',
				async ({ params, query, erp }) => {
					const { periodType, date } = workReportPeriodQuerySchema.parse(query);
					return ok(await service.employeePeriod((await context(erp)).scope, id(params), periodType, date));
				},
				{ erp: { permission: ['employee:read'] }, detail: { description: "One employee's weekly or monthly report with every daily report" } },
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
				{ erp: { permission: ['employee:read'] }, detail: { description: 'The owner scores a weekly or monthly report 1 to 5 per aspect' } },
			);
	}
}
