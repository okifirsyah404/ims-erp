import { requireStaff } from '@authorization/require-staff';
import { routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { container } from 'tsyringe';
import { AUTOMATION_SETTINGS_SERVICE_TOKEN } from '../constants/di';
import { customerEmailSwitchesSchema, updateCustomerEmailSwitchesSchema } from '../services/automation-settings.service';

const GUARD = { permission: ['integration:manage'], session: 'required', policy: requireStaff } as const;

/**
 * Customer email switches (`/integrations/notifications`, ADR-0034, BE-6-1).
 *
 * @remarks
 * One switch per topic (`quotation.sent`, `invoice.issued`,
 * `receipt.recorded`), on by default. Switch one off when a webhook consumer
 * sends that message instead (for example by WhatsApp).
 */
export class NotificationSettingsController {
	static plugin() {
		const service = container.resolve(AUTOMATION_SETTINGS_SERVICE_TOKEN);

		return domainPlugin({ name: 'integrations-notifications', prefix: '/integrations/notifications', tags: ['Automation'], guards: 'erp' })
			.get('', async () => ok(await service.customerEmailSwitches()), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'Read the customer email switches',
					description: 'Whether the ERP emails the customer for each topic. Default on.',
					permission: ['integration:manage'],
					response: customerEmailSwitchesSchema,
				}),
			})
			.put('', async ({ body, erp }) => ok(await service.updateCustomerEmailSwitches(updateCustomerEmailSwitchesSchema.parse(body), erp.session.user.id)), {
				erp: GUARD,
				detail: routeDoc({
					summary: 'Change the customer email switches',
					description: 'Turns the customer email of one or more topics on or off; topics left out keep their value.',
					permission: ['integration:manage'],
					body: updateCustomerEmailSwitchesSchema,
					response: customerEmailSwitchesSchema,
				}),
			});
	}
}
