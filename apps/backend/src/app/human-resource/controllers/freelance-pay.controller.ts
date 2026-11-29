import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { container } from 'tsyringe';
import { FREELANCE_PAY_SERVICE_TOKEN } from '../constants/di';
import { freelancePayQuerySchema } from '../contracts/hr-records.contract';
import { hrContext } from './hr-context';

/**
 * Freelance pay recap (`/human-resources/freelance-pay`, B-45, KL-4): the
 * valid working days and the amount due per freelance employee for a period.
 * Read with `payroll:read` (HR, finance, owner); paying is finance's M09-18.
 */
export class FreelancePayController {
	static plugin() {
		const service = container.resolve(FREELANCE_PAY_SERVICE_TOKEN);
		const context = hrContext();

		return domainPlugin({ name: 'hr-freelance-pay', prefix: '/human-resources/freelance-pay', tags: ['Human Resource'], guards: 'erp' }).get(
			'',
			async ({ query, erp }) => {
				const { from, to } = freelancePayQuerySchema.parse(query);
				return ok(await service.summary((await context(erp)).scope, from, to));
			},
			{
				erp: { permission: ['payroll:read'] },
				detail: { description: 'Valid working days and amount due per freelance employee in a period' },
			},
		);
	}
}
