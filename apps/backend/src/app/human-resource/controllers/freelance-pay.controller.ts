import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { container } from 'tsyringe';
import { FREELANCE_PAY_SERVICE_TOKEN, FREELANCE_WAGE_SERVICE_TOKEN } from '../constants/di';
import { freelanceWageListQuerySchema, freelanceWagePaySchema, freelanceWageVoidSchema, type TFreelanceWageView } from '../contracts/freelance-wage.contract';
import { freelancePaySummarySchema, freelanceWageViewSchema } from '../contracts/freelance-pay-response.contract';
import { freelancePayQuerySchema, recordIdParamSchema } from '../contracts/hr-records.contract';
import type { TFreelancePaySummary } from '../services/freelance-pay.service';
import { hrContext } from './hr-context';

/** `/docs` must match what the freelance pay services return. */
export type TFreelancePayDocs = [
	AssertDoc<DocFits<TFreelancePaySummary, typeof freelancePaySummarySchema>>,
	AssertDoc<DocFits<TFreelanceWageView, typeof freelanceWageViewSchema>>,
];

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
					detail: routeDoc({
						summary: 'Recap the freelance pay of a period',
						description:
							'Per freelance employee of the caller’s organization: the days with an accepted site check-in, the valid days (check-in plus that day’s daily report), the amount due (daily freelancers: valid days x daily rate; lump-sum freelancers are paid per job), the days a live wage already paid, and the wages of the period (voided ones included). The period is at most 62 days.',
						permission: ['payroll:read'],
						query: freelancePayQuerySchema,
						response: freelancePaySummarySchema,
					}),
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
					detail: routeDoc({
						summary: 'List the freelance wages of a period',
						description: 'Freelance wages touching the period (daily wages whose period overlaps it, lump sums created in it), voided ones included, optionally of one employee, each with its paid days.',
						permission: ['payroll:read'],
						query: freelanceWageListQuerySchema,
						response: freelanceWageViewSchema.array(),
					}),
				},
			)
			.post(
				'/wages',
				async ({ body, erp, status }) => status(201, created(await wages.pay(await context(erp), freelanceWagePaySchema.parse(body)))),
				{
					erp: { permission: ['payment:execute'] },
					detail: routeDoc({
						summary: 'Pay a freelance wage',
						description:
							'Pays a freelance employee from the recap, in one transaction: the wage (and, for a daily freelancer, one row per valid unpaid day), the accrual journal, one labor cost per project (a daily rate is split evenly over the projects checked in that day) and the executed disbursement from `cashBankAccountId`. `rateType` must match how the employee is paid: `daily` pays every valid unpaid day of `from`..`to`, `lump_sum` pays one job of one project. Paying moves cash, hence `payment:execute`.',
						permission: ['payment:execute'],
						body: freelanceWagePaySchema,
						response: freelanceWageViewSchema,
						status: 201,
						errors: {
							404: 'The employee is not a freelance employee of the caller’s organization (`hr.freelanceWage.notFreelance`)',
							409: 'Some of the days were paid meanwhile; refresh the recap (`hr.freelanceWage.alreadyPaid`)',
							422: 'The employee is paid another way than `rateType`, the period has no valid unpaid day, the lump-sum project was not found, or the daily rate is not set (`hr.freelanceWage.rateType`, `nothingToPay`, `project`, `hr.freelance.rateRequired`)',
						},
					}),
				},
			)
			.post(
				'/wages/:id/void',
				async ({ params, body, erp }) =>
					ok(await wages.void(await context(erp), recordIdParamSchema.parse(params).id, freelanceWageVoidSchema.parse(body).reason)),
				{
					erp: { permission: ['payment:execute'] },
					detail: routeDoc({
						summary: 'Void a paid freelance wage',
						description:
							'Corrects a paid wage with a reason, in one transaction: the cash movement and the accrual journal are reversed, the project labor costs voided and the paid days freed so they can be paid again. The wage stays, as `void`, and keeps the days it covered.',
						permission: ['payment:execute'],
						params: recordIdParamSchema,
						body: freelanceWageVoidSchema,
						response: freelanceWageViewSchema,
						errors: {
							404: 'The wage does not exist in the caller’s organization (`hr.notFound.freelanceWage`)',
							409: 'Only a paid wage can be voided (`hr.freelanceWage.notPaid`)',
						},
					}),
				},
			);
	}
}
