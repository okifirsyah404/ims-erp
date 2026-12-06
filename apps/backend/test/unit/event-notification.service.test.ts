/**
 * BE-6-1 (ADR-0034): the ERP's own notices for business events.
 *
 * Staff in-app plus email to the record owner (or the permission holders for
 * licence, bill and approval notices), customer email for quotation sent,
 * invoice issued and receipt recorded only when its switch is on, nothing
 * for feed-only topics. Customer email switches default on.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TEventSelect } from '@drizzle/schemas/automation.schema';
import type { IAutomationSettingsRepository } from '../../src/app/automation/repositories/automation-settings.repository';
import { AutomationSettingsService } from '../../src/app/automation/services/automation-settings.service';
import { EventNotificationService } from '../../src/app/notification/services/event-notification.service';
import type { TNotifyInput } from '../../src/app/notification/services/exported-notification.service';

let notified: TNotifyInput[];
let mails: { to: string; subject: string }[];
let switches: Record<string, boolean>;

function event(topic: string, payload: Record<string, unknown>): TEventSelect {
	return { id: `ev-${topic}`, topic, aggregateType: 'record', aggregateId: 'r1', payload, dedupeKey: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null };
}

const service = new EventNotificationService({
	notify: async (input) => void notified.push(input),
	people: async (ids) => new Map(ids.map((id) => [id, { name: `User ${id}`, email: `${id}@test.local` }])),
	holders: async (permission) => (permission === 'quotation:approve' ? ['owner-1'] : permission === 'license:extend' ? ['sales-1', 'owner-1'] : []),
	customerEmailOn: async (topic) => switches[topic] ?? true,
	renderStaff: async (input) => ({ subject: `staff ${input.notice} ${input.reference}`, html: '', text: '' }),
	renderCustomer: async (input) => ({ subject: `customer ${String(input.notice)} ${String(input.code)}`, html: '', text: '' }),
	sendMail: async (payload) => void mails.push({ to: payload.to, subject: payload.subject }),
});

beforeEach(() => {
	notified = [];
	mails = [];
	switches = {};
});

describe('staff notices', () => {
	test('a submitted quotation goes to the holders of quotation:approve, in-app and by email', async () => {
		await service.onEvent(event('quotation.submitted', { code: 'Q-1' }));
		expect(notified).toEqual([
			expect.objectContaining({ userIds: ['owner-1'], templateCode: 'automation.business_event', variables: { topic: 'quotation.submitted', reference: 'Q-1' } }),
		]);
		expect(mails).toEqual([{ to: 'owner-1@test.local', subject: 'staff quotationSubmitted Q-1' }]);
	});

	test('owners: lead owner, follow-up owner, ticket assignee; licence reminders to license:extend holders', async () => {
		expect(await service.recipients(event('lead.created', { reference: 'L-1', ownerUserId: 'sales-2' }))).toEqual(['sales-2']);
		expect(await service.recipients(event('quotation.follow_up_due', { code: 'Q-1', owner: { userId: 'sales-1' } }))).toEqual(['sales-1']);
		expect(await service.recipients(event('service_ticket.updated', { code: 'T-1', assignee: { userId: 'tech-1', name: 'Tech' } }))).toEqual(['tech-1']);
		expect(await service.recipients(event('license.due', { code: 'LC-1' }))).toEqual(['sales-1', 'owner-1']);
	});

	test('feed-only topics notify nobody', async () => {
		await service.onEvent(event('supplier_bill.recorded', { code: 'B-1' }));
		await service.onEvent(event('quotation.approved', { code: 'Q-1' }));
		expect(notified).toEqual([]);
		expect(mails).toEqual([]);
	});
});

describe('customer emails', () => {
	const invoice = event('invoice.issued', { code: 'INV-1', grandTotal: 1_000_000_00, dueDate: '2026-12-31', customer: { name: 'PT Maju', email: 'ap@maju.test' } });

	test('sent when the switch is on (default), not when it is off', async () => {
		await service.onEvent(invoice);
		expect(mails).toEqual([{ to: 'ap@maju.test', subject: 'customer invoiceIssued INV-1' }]);
		switches['invoice.issued'] = false;
		await service.onEvent(invoice);
		expect(mails).toHaveLength(1);
	});

	test('no email without a customer address', async () => {
		await service.onEvent(event('receipt.recorded', { code: 'R-1', customer: { name: 'PT Maju', email: null } }));
		expect(mails).toEqual([]);
	});
});

describe('customer email switches', () => {
	test('default on; a stored false turns one off; updates touch only the given topics', async () => {
		const stored = new Map<string, string | null>();
		const repo: IAutomationSettingsRepository = {
			group: async () => stored,
			put: async (_group, key, value) => void stored.set(key, value),
			mcpTools: async () => new Map(),
			putMcpTool: async () => {},
		};
		const settings = new AutomationSettingsService(repo);
		expect(await settings.customerEmailSwitches()).toEqual({ 'quotation.sent': true, 'invoice.issued': true, 'receipt.recorded': true });
		expect(await settings.updateCustomerEmailSwitches({ 'invoice.issued': false }, 'owner-1')).toEqual({ 'quotation.sent': true, 'invoice.issued': false, 'receipt.recorded': true });
		expect(await settings.isCustomerEmailOn('invoice.issued')).toBe(false);
	});
});
