import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { container } from 'tsyringe';
import { FREELANCE_PAY_SERVICE_TOKEN, FREELANCE_WAGE_SERVICE_TOKEN } from '../constants/di';
import { freelanceWageListQuerySchema, freelanceWagePaySchema, freelanceWageVoidSchema } from '../contracts/freelance-wage.contract';
import { freelancePayQuerySchema, recordIdParamSchema } from '../contracts/hr-records.contract';
import { hrContext } from './hr-context';

/**
 * Freelance pay recap (`/human-resources/freelance-pay`, B-45, KL-4): the
 * valid working days and the amount due per freelance employee for a period.
 * Read with `payroll:read` (HR, finance, owner).
 *
 * @remarks
 * M09-18: finance pays a wage from the recap (`POST /wages`) and voids a paid
 * one (`POST /wages/:id/void`), both with `payment:execute`: paying moves
 * cash, so HR without the payment grant only reads.
 */
export class FreelancePayController {
	static plugin() {
		const service = container.resolve(FREELANCE_PAY_SERVICE_TOKEN);
		const wages = container.resolve(FREELANCE_WAGE_SERVICE_TOKEN);
		const context = hrContext();

		return domainPlugin({ name: 'hr-freelance-pay', prefix: '/human-resources/freelance-pay', tags: ['Human Resource'], guards: 'erp' })
			.get(
				'',
				async ({ query, erp }) => {
					const { from, to } = freelancePayQuerySchema.parse(query);
					return ok(await service.summary((await context(erp)).scope, from, to));
				},
				{
					erp: { permission: ['payroll:read'] },
					detail: { description: 'Valid working days, paid days and amount due per freelance employee in a period' },
				},
			)
			.get(
				'/wages',
				async ({ query, erp }) => {
					const { from, to, employeeId } = freelanceWageListQuerySchema.parse(query);
					return ok(await wages.list((await context(erp)).scope, from, to, employeeId));
				},
				{
					erp: { permission: ['payroll:read'] },
					detail: { description: 'Freelance wages of a recap period with their paid days (M09-18)' },
				},
			)
			.post(
				'/wages',
				async ({ body, erp, status }) => status(201, created(await wages.pay(await context(erp), freelanceWagePaySchema.parse(body)))),
				{
					erp: { permission: ['payment:execute'] },
					detail: {
						description:
							'Pays a freelance wage from the recap: records it, posts the project labour cost and executes the disbursement in one transaction (M09-18)',
					},
				},
			)
			.post(
				'/wages/:id/void',
				async ({ params, body, erp }) =>
					ok(await wages.void(await context(erp), recordIdParamSchema.parse(params).id, freelanceWageVoidSchema.parse(body).reason)),
				{
					erp: { permission: ['payment:execute'] },
					detail: { description: 'Voids a paid freelance wage: reverses the cash movement, the accrual and its project costs (M09-18)' },
				},
			);
	}
}
