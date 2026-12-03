import { container } from 'tsyringe';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { ok, okPaginated } from '@http/response';
import {
	notificationIdParamsSchema,
	notificationQuerySchema,
} from '../contracts/notification.contract';
import {
	notificationReadAllSchema,
	notificationRecordSchema,
	notificationUnreadCountSchema,
} from '../contracts/notification-response.contract';
import { NOTIFICATION_SERVICE_TOKEN } from '../constants/di';
import type { NotificationService } from '../services/notification.service';

/** Drift guards: the documented `data` schemas must equal what the service returns. */
export type TNotificationDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<NotificationService['markRead']>>, typeof notificationRecordSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<NotificationService['list']>>['data'][number], typeof notificationRecordSchema>>,
];

/**
 * The caller's own inbox over HTTP.
 *
 * @remarks
 * App-scope, so the plugin rides `sessionGuard` only — no `erp` macro and no
 * `x-organization-id` (D13). A user reads their notifications from every
 * organization they belong to, and a fresh login has no active organization
 * yet, which `erpGuard` would reject with 403.
 *
 * The caller's id always comes from the guard-resolved session, never from a
 * path or body field. There is no endpoint that reads another user's inbox, so
 * ownership cannot be widened by a request.
 *
 * @throws 400 When the query or the id is malformed
 * @throws 401 When unauthenticated
 * @throws 404 When the id is not the caller's (never 403 — see the module doc)
 */
export class NotificationController {
	/**
	 * Builds the Elysia plugin mounting the four inbox routes.
	 *
	 * @returns An Elysia instance with `/pushNotifications` mounted
	 */
	static plugin() {
		const service = container.resolve<NotificationService>(
			NOTIFICATION_SERVICE_TOKEN,
		);

		return domainPlugin({
			name: 'notifications',
			prefix: '/notifications',
			tags: ['Notification'],
			guards: 'session',
		})
			.get(
				'',
				async ({ query, erp }) =>
					okPaginated(
						await service.list(
							erp.session.user.id,
							notificationQuerySchema.parse(query),
						),
					),
				{
					erpSession: { session: true },
					detail: routeDoc({
						summary: "List the caller's notifications",
						description:
							"The signed-in user's own inbox, newest first, across every organization they belong to (no organization is needed). `unreadOnly=true` leaves out rows already read. Soft-deleted rows are never listed, and there is no way to read another user's inbox.",
						query: notificationQuerySchema,
						response: notificationRecordSchema,
						paginated: true,
					}),
				},
			)
			// Declared before `/:id/...`: a static segment must win over a
			// parameter, and Elysia's router only guarantees that when the
			// static route is registered first.
			.get(
				'/unread-count',
				async ({ erp }) => ok({ count: await service.unreadCount(erp.session.user.id) }),
				{
					erpSession: { session: true },
					detail: routeDoc({
						summary: "Count the caller's unread notifications",
						description:
							'Number of the signed-in user\'s notifications whose status is not `read` (soft-deleted rows excluded). Used for the bell badge.',
						response: notificationUnreadCountSchema,
					}),
				},
			)
			.patch(
				'/:id/read',
				async ({ params, erp }) =>
					ok(await service.markRead(params.id, erp.session.user.id)),
				{
					erpSession: { session: true },
					params: notificationIdParamsSchema,
					detail: routeDoc({
						summary: 'Mark one notification as read',
						description:
							"Sets the caller's notification to status `read` and stamps `readAt`, then pushes `notification.updated` and the new unread count to the caller's open tabs over the realtime channel. Calling it again on a row already read succeeds and restamps `readAt`. A notification owned by another user is reported as not found, never forbidden, so the id's existence is not revealed.",
						params: notificationIdParamsSchema,
						response: notificationRecordSchema,
						errors: { 404: 'No notification with that id belongs to the caller (`notification.notFound`)' },
					}),
				},
			)
			.post(
				'/read-all',
				async ({ erp }) => {
					const changed = await service.markAllRead(erp.session.user.id);
					return ok({ changed });
				},
				{
					erpSession: { session: true },
					detail: routeDoc({
						summary: 'Mark every unread notification as read',
						description:
							"Marks all of the caller's unread notifications `read` in one statement and pushes the new unread count (0) to the caller's open tabs. `changed` is how many rows were updated; an already-read inbox answers 200 with `changed: 0`.",
						response: notificationReadAllSchema,
					}),
				},
			);
	}
}
