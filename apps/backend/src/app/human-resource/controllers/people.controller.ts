import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { HR_PEOPLE_SERVICE_TOKEN } from '../constants/di';
import { employeePersonRefSchema } from '../contracts/employee-response.contract';
import type { TPersonRef } from '../services/people.service';
import { hrContext } from './hr-context';

/** Drift guard: the response is the service's own type. */
export type THrPeopleDocs = [AssertDoc<DocFits<TPersonRef, typeof employeePersonRefSchema>>];

/**
 * M08 addition to the ERP-0034 employee surface: the active-employee picker
 * of the record forms (`employee:read`). The salary bank account moved to
 * `/finance/employee-bank-accounts` (ERP-0119).
 */
export class HrPeopleController {
	static plugin() {
		const service = container.resolve(HR_PEOPLE_SERVICE_TOKEN);
		const context = hrContext();

		return domainPlugin({ name: 'hr-people', prefix: '/human-resources', tags: ['Human Resource'], guards: 'erp' })
			.get('/active-employees', async ({ erp }) => ok(await service.listActive((await context(erp)).scope)), {
				erp: { permission: ['employee:read'] },
				detail: routeDoc({
					summary: 'List active employees for the record forms',
					description:
						'The employees whose employment status is `active` that the caller sees (own organization and company-level; any organization for an application admin), as id, code and name only, for the pickers of the attendance, leave, overtime, task and salary forms. Not paginated.',
					permission: ['employee:read'],
					response: z.array(employeePersonRefSchema),
				}),
			});
	}
}
