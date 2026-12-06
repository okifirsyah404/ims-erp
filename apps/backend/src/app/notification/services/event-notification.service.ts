import type { TEventSelect } from '@drizzle/schemas/automation.schema';
import { formatIdr } from '@ims-erp/common/money';
import { pinoLogger } from '@providers/logger/logger';
import type { MailPayload } from '@providers/mailer/mailer.transport';
import type { TStaffNoticeKey } from '@providers/mailer/mailer.templates';
import type { TNotifyInput } from './exported-notification.service';

/** Customer email topics and their switch check (automation module contract). */
export type TCustomerEmailSwitch = (topic: 'quotation.sent' | 'invoice.issued' | 'receipt.recorded') => Promise<boolean>;

/** Everything the notifier reaches outside this module, as plain functions (testable). */
export type TEventNotificationDeps = {
	notify: (input: TNotifyInput) => Promise<void>;
	/** `userId -> { name, email }` (user module contract). */
	people: (userIds: string[]) => Promise<Map<string, { name: string; email: string }>>;
	/** Active staff holding a permission now (authorization layer). */
	holders: (permission: string) => Promise<string[]>;
	customerEmailOn: TCustomerEmailSwitch;
	renderStaff: (input: { name: string; notice: TStaffNoticeKey; reference: string }) => Promise<Omit<MailPayload, 'to'>>;
	renderCustomer: (input: Record<string, unknown>) => Promise<Omit<MailPayload, 'to'>>;
	sendMail: (payload: MailPayload) => Promise<void>;
};

const STAFF_NOTICE: Record<string, TStaffNoticeKey> = {
	'lead.created': 'leadCreated',
	'lead.follow_up_due': 'leadFollowUpDue',
	'quotation.follow_up_due': 'quotationFollowUpDue',
	'license.due': 'licenseDue',
	'supplier_bill.due': 'supplierBillDue',
	'service_ticket.updated': 'serviceTicketUpdated',
	'quotation.submitted': 'quotationSubmitted',
};

type Payload = Record<string, any>;

/** The record's human reference: lead reference, document code. */
export function referenceOf(payload: Payload): string {
	return String(payload.reference ?? payload.code ?? '');
}

/**
 * The ERP's own notifications for business events (ADR-0034, BE-6-1): what
 * used to reach people only through n8n.
 *
 * @remarks
 * - Staff, in-app plus email, to the owner of the record: lead created and
 *   follow-ups (owner), quotation follow-ups (creator), ticket changes
 *   (assignee), licence and supplier-bill reminders (holders of
 *   `license:extend` / `bill:record`, those records have no single owner),
 *   and a submitted quotation to the holders of `quotation:approve`.
 * - Customer, email, for `quotation.sent` (share link), `invoice.issued` and
 *   `receipt.recorded`, each only when its switch is on.
 * - Everything else is feed only. Never throws; email bodies and links are
 *   never logged.
 */
export class EventNotificationService {
	constructor(private readonly deps: TEventNotificationDeps) {}

	async onEvent(event: TEventSelect): Promise<void> {
		try {
			await Promise.all([this.staff(event), this.customer(event)]);
		} catch (error) {
			pinoLogger.error({ err: error, eventId: event.id, topic: event.topic }, 'event notification failed');
		}
	}

	/** Staff who should hear about the event. */
	async recipients(event: TEventSelect): Promise<string[]> {
		const payload = event.payload as Payload;
		switch (event.topic) {
			case 'lead.created':
				return payload.ownerUserId ? [payload.ownerUserId] : this.deps.holders('lead:assign');
			case 'lead.follow_up_due':
			case 'quotation.follow_up_due':
				return payload.owner?.userId ? [payload.owner.userId] : [];
			case 'service_ticket.updated':
				return payload.assignee?.userId ? [payload.assignee.userId] : [];
			case 'license.due':
				return this.deps.holders('license:extend');
			case 'supplier_bill.due':
				return this.deps.holders('bill:record');
			case 'quotation.submitted':
				return this.deps.holders('quotation:approve');
			default:
				return [];
		}
	}

	private async staff(event: TEventSelect): Promise<void> {
		const notice = STAFF_NOTICE[event.topic];
		if (!notice) return;
		const userIds = [...new Set(await this.recipients(event))];
		if (userIds.length === 0) return;
		const reference = referenceOf(event.payload as Payload);
		await this.deps.notify({
			userIds,
			templateCode: 'automation.business_event',
			variables: { topic: event.topic, reference },
			sourceType: event.aggregateType ?? 'event',
			sourceId: event.id,
			metadata: { topic: event.topic, aggregateType: event.aggregateType, aggregateId: event.aggregateId },
		});
		const people = await this.deps.people(userIds);
		for (const userId of userIds) {
			const person = people.get(userId);
			if (!person?.email) continue;
			const mail = await this.deps.renderStaff({ name: person.name, notice, reference });
			await this.deps.sendMail({ to: person.email, ...mail });
		}
	}

	private async customer(event: TEventSelect): Promise<void> {
		const payload = event.payload as Payload;
		const topic = event.topic;
		if (topic !== 'quotation.sent' && topic !== 'invoice.issued' && topic !== 'receipt.recorded') return;
		const to = payload.customer?.email;
		if (!to || !(await this.deps.customerEmailOn(topic))) return;
		const name = payload.customer?.name ?? '';
		const mail =
			topic === 'quotation.sent'
				? await this.deps.renderCustomer({ notice: 'quotationSent', name, code: payload.code, title: payload.title ?? '', total: formatIdr(payload.grandTotal ?? 0), url: payload.pdf?.url ?? null })
				: topic === 'invoice.issued'
					? await this.deps.renderCustomer({ notice: 'invoiceIssued', name, code: payload.code, total: formatIdr(payload.grandTotal ?? 0), dueDate: payload.dueDate ?? '' })
					: await this.deps.renderCustomer({
							notice: 'receiptRecorded',
							name,
							code: payload.code,
							amount: formatIdr(payload.amount ?? 0),
							invoiceCode: payload.invoice?.code ?? '',
							outstanding: formatIdr(payload.invoice?.outstandingTotal ?? 0),
						});
		await this.deps.sendMail({ to, ...mail });
	}
}
