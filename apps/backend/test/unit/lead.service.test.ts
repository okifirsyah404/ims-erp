/**
 * Lead and website-inquiry unit tests (ADR-0011 step 3b; customer-first DB-4).
 *
 * @remarks
 * Record rules the database cannot express: visibility (managers see all,
 * others only their own; invisible = 404), assignment (managers only,
 * assignee must be a member with `lead:read`), conversion (open leads only),
 * customer-first creation with item lines, and website capture (idempotent
 * replays, attachment limits).
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TCustomerSelect } from '@drizzle/schemas/customer.schema';
import type { TTx } from '@drizzle/types';
import type {
	LeadStatus,
	TLeadActivitySelect,
	TLeadItemSelect,
	TLeadSelect,
} from '@drizzle/schemas/project.schema';
import { type ErpPermissionRequest, LEAD_SOURCE_VALUES, zodIssuesToFormErrors } from '@ims-erp/common';
import { LEAD_SOURCES } from '@drizzle/schemas/project.schema';
import { createLeadSchema } from '../../src/app/project/contracts/lead.contract';
import type {
	ILeadActivityRepository,
	ILeadAttachmentRepository,
	ILeadItemRepository,
	ILeadRepository,
	TInquiryCreateData,
	TLeadAttachmentData,
	TLeadCreateData,
	TLeadItemCreateData,
	TLeadPaginationRequest,
	TLeadUpdateData,
} from '../../src/app/project/contracts/lead.repository.interface';
import { rfqSubmissionSchema } from '../../src/app/project/contracts/website-inquiry.contract';
import {
	LeadAlreadyConvertedError,
	LeadAssigneeInvalidError,
	LeadAssignForbiddenError,
	LeadClosedError,
	LeadLostError,
	LeadNotFoundError,
	WebsiteInquiryError,
} from '../../src/app/project/errors/lead.errors';
import { LeadService, type TLeadContext } from '../../src/app/project/services/lead.service';
import { WebsiteInquiryService } from '../../src/app/project/services/website-inquiry.service';

const ORG = 'org-sales';
const MANAGER: TLeadContext = { organizationId: ORG, actorUserId: 'manager', canManage: true };
const ALICE: TLeadContext = { organizationId: ORG, actorUserId: 'alice', canManage: false };
const BOB: TLeadContext = { organizationId: ORG, actorUserId: 'bob', canManage: false };
const MEMBER_ROLES: Record<string, string> = {
	manager: 'member,sales',
	alice: 'member,sales',
	bob: 'member,sales',
	clerk: 'member,warehouse',
};
const ACTIVE_CUSTOMER = '01920000-0000-7000-8000-0000000000c1';
const PRODUCT = '01920000-0000-7000-8000-0000000000p1';

class FakeLeads implements ILeadRepository {
	rows: TLeadSelect[] = [];
	raceOnNextInquiry = false;

	async paginate(request: TLeadPaginationRequest) {
		const data = this.rows.filter(
			(row) => request.ownerUserId === undefined || row.ownerUserId === request.ownerUserId,
		);
		return { meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: data.length, totalPages: 1 }, data };
	}
	async listFollowUpsDue(until: Date) {
		return this.rows.filter(
			(row) => row.nextFollowUpAt && row.nextFollowUpAt <= until && !['won', 'lost'].includes(row.status),
		);
	}
	async findById(id: string) {
		return this.rows.find((row) => row.id === id) ?? null;
	}
	async findByIdempotencyKey(key: string) {
		return this.rows.find((row) => row.idempotencyKey === key) ?? null;
	}
	async create(data: TLeadCreateData) {
		const row = { ...data, id: crypto.randomUUID(), status: 'new', createdAt: new Date() } as unknown as TLeadSelect;
		this.rows.push(row);
		return row;
	}
	async createInquiry(data: TInquiryCreateData, _tx?: TTx) {
		if (this.raceOnNextInquiry) {
			this.raceOnNextInquiry = false;
			this.rows.push({ ...data, id: crypto.randomUUID(), reference: 'RFQ-FIRST' } as unknown as TLeadSelect);
			throw Object.assign(new Error('duplicate'), { code: '23505' });
		}
		const row = { ...data, id: crypto.randomUUID(), source: 'website', status: 'new', ownerUserId: null, createdAt: new Date() } as unknown as TLeadSelect;
		this.rows.push(row);
		return row;
	}
	async update(id: string, patch: TLeadUpdateData) {
		const row = await this.findById(id);
		return row && row.status !== 'won' ? Object.assign(row, patch) : null;
	}
	async setStatus(id: string, status: LeadStatus, lostReason: string | null) {
		const row = await this.findById(id);
		return row && row.status !== 'won' ? Object.assign(row, { status, lostReason }) : null;
	}
	async markQuoted(id: string) {
		const row = await this.findById(id);
		return row && ['new', 'contacted', 'survey'].includes(row.status)
			? Object.assign(row, { status: 'quotation' as LeadStatus })
			: null;
	}
	async assign(id: string, ownerUserId: string | null) {
		const row = await this.findById(id);
		return row ? Object.assign(row, { ownerUserId }) : null;
	}
	async markConverted(id: string) {
		const row = await this.findById(id);
		if (!row || row.status === 'won' || row.status === 'lost' || row.convertedAt) return null;
		return Object.assign(row, { status: 'won', convertedAt: new Date() });
	}
	async softDelete(id: string) {
		const index = this.rows.findIndex((row) => row.id === id);
		if (index >= 0) this.rows.splice(index, 1);
		return index >= 0;
	}
}

class FakeItems implements ILeadItemRepository {
	rows: (TLeadItemSelect & { leadId: string })[] = [];
	async listByLead(leadId: string) {
		return this.rows.filter((row) => row.leadId === leadId);
	}
	async listByLeads(leadIds: string[]) {
		return this.rows.filter((row) => leadIds.includes(row.leadId));
	}
	async replace(leadId: string, items: TLeadItemCreateData[]) {
		this.rows = this.rows.filter((row) => row.leadId !== leadId);
		this.rows.push(
			...items.map((item) => ({ ...item, id: crypto.randomUUID(), leadId, createdAt: new Date(), updatedAt: new Date(), deletedAt: null }) as TLeadItemSelect & { leadId: string }),
		);
	}
}

class FakeAttachments implements ILeadAttachmentRepository {
	rows: (TLeadAttachmentData & { id: string; leadId: string })[] = [];
	async listByLead(leadId: string) {
		return this.rows.filter((a) => a.leadId === leadId) as never;
	}
	async createMany(leadId: string, files: TLeadAttachmentData[], _tx?: TTx) {
		this.rows.push(...files.map((file) => ({ ...file, id: crypto.randomUUID(), leadId })));
	}
}

class FakeActivities implements ILeadActivityRepository {
	rows: TLeadActivitySelect[] = [];
	async listByLead(leadId: string) {
		return this.rows.filter((row) => row.leadId === leadId);
	}
	async create(data: Parameters<ILeadActivityRepository['create']>[0]) {
		const row = { ...data, id: crypto.randomUUID() } as TLeadActivitySelect;
		this.rows.push(row);
		return row;
	}
}

const leadInput = (extra: Record<string, unknown> = {}) =>
	createLeadSchema.parse({ customerId: ACTIVE_CUSTOMER, source: 'phone', ...extra });

const published: { topic: string; id: string }[] = [];
const outbox = { publish: async (topic: string, aggregate: { id: string }) => void published.push({ topic, id: aggregate.id }) as never };

describe('LeadService', () => {
	let leads: FakeLeads;
	let activities: FakeActivities;
	let service: LeadService;

	const customerService = {
		getActiveCustomer: async (id: string) => (id === ACTIVE_CUSTOMER ? ({ id, name: 'Budi' } as TCustomerSelect) : null),
		leadCustomerRefs: async (ids: string[]) =>
			new Map(ids.map((id) => [id, { id, code: 'C-1', name: 'Budi', customerType: 'individual', companyId: null, companyName: null, email: null, phone: null }])),
		searchCustomerIds: async () => [ACTIVE_CUSTOMER],
		findOrCreateProspect: async () => ({ id: ACTIVE_CUSTOMER, name: 'Budi' }) as never,
		findCustomerByEmail: async () => null,
	};

	beforeEach(() => {
		leads = new FakeLeads();
		activities = new FakeActivities();
		service = new LeadService(
			leads,
			new FakeItems(),
			activities,
			new FakeAttachments(),
			customerService as never,
			{ getMemberRole: async (organizationId: string, userId: string) => (organizationId === ORG ? (MEMBER_ROLES[userId] ?? null) : null) },
			{
				hasPermission: async (_org: string, roles: readonly string[], request: ErpPermissionRequest) =>
					!(roles.includes('warehouse') && 'lead' in request),
			},
			{ getUser: async (id: string) => ({ id, name: `User ${id}` }) as never },
			{
				productsById: async (ids: string[]) =>
					new Map(ids.map((id) => [id, { id, code: 'P-1', sku: 'SKU-1', name: 'Kamera', unitLabel: 'unit', productKind: 'product' }])),
			} as never,
			{ detail: async () => ({ files: [] }), downloadFile: async () => ({ url: '' }) } as never,
			outbox,
		);
	});

	test('a new lead is published to n8n as lead.created', async () => {
		published.length = 0;
		const lead = await service.create(ALICE, leadInput());
		expect(lead.customerId).toBe(ACTIVE_CUSTOMER);
		expect(published).toEqual([{ topic: 'lead.created', id: lead.id }]);
	});

	test('a WhatsApp chat needs an email before it can become a customer-first lead', async () => {
		await expect(
			service.captureFromChat('cs-1', { name: 'Budi', whatsapp: '+6281234567890', needs: 'Swing gate' }),
		).rejects.toThrow();
	});

	test('non-managers own what they create and only see their own leads (others answer 404)', async () => {
		const mine = await service.create(ALICE, leadInput({ assignedTo: 'bob' }));
		expect(mine.ownerUserId).toBe('alice');
		await service.create(BOB, leadInput());
		expect((await service.list(ALICE, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data.map((l) => l.ownerUserId)).toEqual(['alice']);
		expect((await service.list(MANAGER, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data).toHaveLength(2);
		await expect(service.get(BOB, mine.id)).rejects.toBeInstanceOf(LeadNotFoundError);
		expect((await service.get(ALICE, mine.id)).assignee).toEqual({ userId: 'alice', name: 'User alice' });
	});

	test('only managers assign, and only to members of their organization with lead access', async () => {
		const lead = await service.create(MANAGER, leadInput({ assignedTo: null }));
		expect(lead.ownerUserId).toBeNull();
		await expect(service.assign(ALICE, lead.id, 'alice')).rejects.toBeInstanceOf(LeadAssignForbiddenError);
		await expect(service.assign(MANAGER, lead.id, 'clerk')).rejects.toBeInstanceOf(LeadAssigneeInvalidError);
		await expect(service.assign(MANAGER, lead.id, 'outsider')).rejects.toBeInstanceOf(LeadAssigneeInvalidError);
		expect((await service.assign(MANAGER, lead.id, 'bob')).ownerUserId).toBe('bob');
	});

	test('a customer is required on manual leads', () => {
		expect(() => createLeadSchema.parse({ source: 'phone' })).toThrow();
	});

	test('the shared lead schema names the field and key of each refusal (P7-6, TF-A)', () => {
		const input = { source: 'phone' };
		const parsed = createLeadSchema.safeParse(input);
		expect(parsed.success).toBe(false);
		expect(zodIssuesToFormErrors(parsed.error?.issues ?? [], input)).toEqual([{ field: 'customerId', key: 'required' }]);
		const negative = { customerId: ACTIVE_CUSTOMER, source: 'phone', estimatedValue: -1 };
		expect(zodIssuesToFormErrors(createLeadSchema.safeParse(negative).error?.issues ?? [], negative)).toEqual([
			{ field: 'estimatedValue', key: 'notNegative' },
		]);
	});

	test('the backend lead sources and the shared schema list the same values', () => {
		expect([...LEAD_SOURCE_VALUES]).toEqual([...LEAD_SOURCES]);
	});

	test('activities set the next follow-up; lost leads block conversion', async () => {
		const lead = await service.create(ALICE, leadInput());
		await service.addActivity(ALICE, lead.id, { activityType: 'survey', notes: 'Survei lokasi', nextFollowUpAt: 1_800_000_000_000 });
		expect((await leads.findById(lead.id))?.nextFollowUpAt).toEqual(new Date(1_800_000_000_000));
		await service.changeStatus(ALICE, lead.id, { status: 'lost', lostReason: 'Harga' });
		await expect(service.convert(ALICE, lead.id)).rejects.toBeInstanceOf(LeadLostError);
	});

	test('conversion marks the existing customer lead won once; a converted lead is closed', async () => {
		const lead = await service.create(ALICE, leadInput());
		const won = await service.convert(ALICE, lead.id);
		expect(won.status).toBe('won');
		await expect(service.convert(ALICE, lead.id)).rejects.toBeInstanceOf(LeadAlreadyConvertedError);
		await expect(service.update(ALICE, lead.id, { needs: 'X' })).rejects.toBeInstanceOf(LeadClosedError);
		await expect(service.changeStatus(ALICE, lead.id, { status: 'contacted' })).rejects.toBeInstanceOf(LeadClosedError);
	});
});

describe('WebsiteInquiryService', () => {
	let leads: FakeLeads;
	let attachments: FakeAttachments;
	let service: WebsiteInquiryService;
	let sequence: number;

	const rfq = rfqSubmissionSchema.parse({
		company: { contactName: 'Sari', email: 'Sari@Example.com', phone: '021-5550101' },
		project: { siteLocation: 'Jakarta', type: 'new-installation' },
		items: [{ productSlug: 'swing-barrier-gate', quantity: 2 }],
		source: 'web',
	});
	const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);

	beforeEach(() => {
		leads = new FakeLeads();
		attachments = new FakeAttachments();
		sequence = 0;
		service = new WebsiteInquiryService(
			leads,
			attachments,
			{ findOrCreateProspect: async () => ({ id: ACTIVE_CUSTOMER }) } as never,
			{
				issueForSource: async () => ({ id: crypto.randomUUID() }),
				attachGeneratedFileTo: async () => ({ id: 'x', fileName: 'x' }),
			} as never,
			{ next: async () => `RFQ-2026-${String(++sequence).padStart(5, '0')}` },
			{ run: <T>(work: (tx: TTx) => Promise<T>) => work({} as TTx) },
			outbox,
		);
	});

	test('an RFQ becomes a customer-first website lead with its documents and a readable summary', async () => {
		const receipt = await service.submitRfq(rfq, [file('denah.pdf'), file('foto.JPG')], 'key-0001');
		expect(receipt).toEqual({ reference: 'RFQ-2026-00001', replayed: false });
		const [lead] = leads.rows;
		expect(lead).toMatchObject({ source: 'website', ownerUserId: null, channel: 'rfq', customerId: ACTIVE_CUSTOMER });
		expect(lead.needs).toContain('Produk: swing-barrier-gate x2');
		expect(attachments.rows).toHaveLength(2);
		expect(attachments.rows.every((row) => row.documentId)).toBe(true);
	});

	test('a replayed Idempotency-Key returns the first reference without a second lead or upload', async () => {
		await service.submitRfq(rfq, [file('denah.pdf')], 'key-0001');
		const replay = await service.submitRfq(rfq, [file('denah.pdf')], 'key-0001');
		expect(replay).toEqual({ reference: 'RFQ-2026-00001', replayed: true });
		expect(leads.rows).toHaveLength(1);
		expect(attachments.rows).toHaveLength(1);
	});

	test('a concurrent duplicate key answers with the winner reference', async () => {
		leads.raceOnNextInquiry = true;
		expect(await service.submitRfq(rfq, [], 'key-0002')).toEqual({ reference: 'RFQ-FIRST', replayed: true });
	});

	test('attachment limits: count, size, and type', async () => {
		const many = Array.from({ length: 11 }, (_, i) => file(`f${i}.pdf`));
		await expect(service.submitRfq(rfq, many, null)).rejects.toBeInstanceOf(WebsiteInquiryError);
		await expect(service.submitRfq(rfq, [file('big.pdf', 25 * 1024 * 1024 + 1)], null)).rejects.toBeInstanceOf(
			WebsiteInquiryError,
		);
		await expect(service.submitRfq(rfq, [file('virus.exe')], null)).rejects.toBeInstanceOf(WebsiteInquiryError);
		expect(leads.rows).toHaveLength(0);
	});
});

describe('LeadService follow-up reminders (ERP-0066)', () => {
	test('due today or past goes to the owner; more than 3 days late is published again as overdue', async () => {
		const events: { topic: string; data: Record<string, unknown>; dedupeKey?: string }[] = [];
		const repo = new FakeLeads();
		const lead = (id: string, at: string, status = 'contacted', owner: string | null = 'sales-1') =>
			({ id, status, ownerUserId: owner, nextFollowUpAt: new Date(at), reference: null, customerId: ACTIVE_CUSTOMER, source: 'phone', needs: null, estimatedValue: null }) as unknown as TLeadSelect;
		repo.rows = [
			lead('today', '2026-11-16T02:00:00Z'),
			lead('late2', '2026-11-14T02:00:00Z'),
			lead('late5', '2026-11-11T02:00:00Z', 'new', null),
			lead('future', '2026-11-18T02:00:00Z'),
			lead('won', '2026-11-10T02:00:00Z', 'won'),
		];
		const service = new LeadService(
			repo,
			new FakeItems(),
			new FakeActivities(),
			new FakeAttachments(),
			{} as never,
			{} as never,
			{} as never,
			{ getUser: async (id: string) => ({ id, name: `User ${id}`, phone: '081100000001', email: null }) as never },
			{} as never,
			{} as never,
			{
				publish: async (topic: string, _aggregate: unknown, data: Record<string, unknown>, options?: { dedupeKey?: string }) => {
					events.push({ topic, data, dedupeKey: options?.dedupeKey });
					return {} as never;
				},
			} as never,
		);
		const result = await service.publishFollowUpNotices(new Date('2026-11-16T01:00:00Z'));
		expect(result).toEqual({ processed: 3, skipped: 0 });
		expect(events.map((event) => [event.data.leadId, event.data.stage, event.data.daysOverdue])).toEqual([
			['today', 'due', 0],
			['late2', 'due', 2],
			['late5', 'overdue', 5],
		]);
		expect(events[0]?.data.owner).toEqual({ userId: 'sales-1', name: 'User sales-1', phone: '081100000001', email: null });
		expect(events[2]?.data.owner).toBeNull();
		expect(events[0]?.dedupeKey).toBe(`lead.follow_up_due:today:${new Date('2026-11-16T02:00:00Z').getTime()}:due`);
	});
});
