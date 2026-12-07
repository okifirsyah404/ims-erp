import type { DependencyContainer } from 'tsyringe';
import { PushNotificationRepository } from './repositories/notification.repository';
import { NotificationService } from './services/notification.service';
import { ExportedNotificationService } from './services/exported-notification.service';
import { dispatchNotification } from './queues/notification.queue';
import { AUTOMATION_SETTINGS_SERVICE_TOKEN } from '@app/automation/constants/di';
import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import { usersHoldingPermission } from '@authorization/user-permission';
import { dispatchMail } from '@providers/mailer/mailer.queue';
import { renderCustomerNoticeEmail, renderStaffNoticeEmail } from '@providers/mailer/mailer.templates';
import { EventNotificationService } from './services/event-notification.service';
import {
	EVENT_NOTIFIER_TOKEN,
	EXPORTED_NOTIFICATION_SERVICE_TOKEN,
	NOTIFICATION_DISPATCHER_TOKEN,
	PUSH_NOTIFICATION_REPOSITORY_TOKEN,
	NOTIFICATION_SERVICE_TOKEN,
} from './constants/di';

export * from './constants/di';

/**
 * Registers the notification module: repository, in-module service, and the
 * exported producer entry point.
 *
 * @remarks
 * Registration order does not matter here — nothing resolves another token at
 * construction time (unlike `registerAudit` → `registerInventory`). Producers
 * resolve `EXPORTED_NOTIFICATION_SERVICE_TOKEN` lazily through their own
 * constructor injection, so this only has to run before the first request.
 */
export function registerNotification(container: DependencyContainer): void {
	container.register(PUSH_NOTIFICATION_REPOSITORY_TOKEN, {
		useClass: PushNotificationRepository,
	});
	container.register(NOTIFICATION_SERVICE_TOKEN, {
		useClass: NotificationService,
	});
	// The enqueue seam. `useValue` (not `useClass`): the dispatcher is a plain
	// function, and a fresh one per resolve would be pointless indirection.
	container.register(NOTIFICATION_DISPATCHER_TOKEN, {
		useValue: dispatchNotification,
	});
	container.register(EXPORTED_NOTIFICATION_SERVICE_TOKEN, {
		useClass: ExportedNotificationService,
	});
	// ADR-0034 (BE-6-1): the ERP's own notices for business events. The user and
	// automation contracts are resolved on call (both register after this module).
	container.register(EVENT_NOTIFIER_TOKEN, {
		useFactory: (c) =>
			new EventNotificationService({
				notify: (input) => c.resolve(EXPORTED_NOTIFICATION_SERVICE_TOKEN).notify(input),
				people: async (ids) => {
					const found = await c.resolve(EXPORTED_USER_SERVICE_TOKEN).summaries(ids);
					return new Map([...found].map(([id, summary]) => [id, { name: summary.name, email: summary.email }]));
				},
				holders: usersHoldingPermission,
				customerEmailOn: (topic) => c.resolve(AUTOMATION_SETTINGS_SERVICE_TOKEN).isCustomerEmailOn(topic),
				renderStaff: renderStaffNoticeEmail,
				renderCustomer: (input) => renderCustomerNoticeEmail(input as never),
				sendMail: dispatchMail,
			}),
	});
}
