/**
 * Quotation (SPH) use cases, ADR-0011 step 3c: money rules, snapshots,
 * visibility, workflow, separation of duties, revisions and validity.
 * Repository and neighbour modules are in-memory fakes.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import { AuditWriterDouble } from '../helpers/audit-writer-double';
import { endOfBusinessDate } from '@utils/business-date.util';
import { quantityTimesPrice } from '@utils/money.util';
import type {
	QuotationStatus,
	TQuotationItemSelect,
	TQuotationSectionSelect,
	TQuotationSelect,
	TQuotationStatusHistorySelect,
} from '@drizzle/schemas/sale.schema';
import type {
	IQuotationRepository,
	TQuotationSectionData,
} from '../../src/app/sale/contracts/quotation.repository.interface';
import { quotationBodySchema, quotationLostSchema } from '../../src/app/sale/contracts/quotation.contract';
import {
	QuotationCustomerUnavailableError,
	QuotationDiscountTooLargeError,
	QuotationItemUnavailableError,
	QuotationLeadNotFoundError,
	QuotationNotFoundError,
	QuotationSelfApprovalError,
	QuotationStateError,
} from '../../src/app/sale/errors/quotation.errors';
import { QuotationService, type TQuotationContext } from '../../src/app/sale/services/quotation.service';
import { ProjectNotJoinableError } from '../../src/app/project/errors/project.errors';
import { computeTotals } from '../../src/app/sale/utils/quotation-totals';
import { copySections } from '../../src/app/sale/utils/quotation-sections';
import { isQuotationExpired, quotationExpiresAt } from '../../src/app/sale/utils/quotation-validity';

const CUSTOMER = '0190a1b2-0000-7000-8000-0000000000c1';
const INACTIVE = '0190a1b2-0000-7000-8000-0000000000c2';
const CONTACT = '0190a1b2-0000-7000-8000-0000000000d1';
const ITEM = '0190a1b2-0000-7000-8000-0000000000a1';
const LEAD = '0190a1b2-0000-7000-8000-0000000000e1';

class FakeQuotations implements IQuotationRepository {
	rows: TQuotationSelect[] = [];
	items = new Map<string, TQuotationItemSelect[]>();
	sections = new Map<string, TQuotationSectionSelect[]>();
	history: TQuotationStatusHistorySelect[] = [];
	private seq = 0;

	// B-31: tickets billed by a live SPH.
	async findLiveByTicket(ticketId: string) {
		return this.rows.find((row) => row.ticketId === ticketId && !['rejected', 'superseded', 'lost'].includes(row.status)) ?? null;
	}

	private log(quotationId: string, fromStatus: string | null, toStatus: string, by: string) {
		this.history.push({ quotationId, fromStatus, toStatus, changedBy: by } as TQuotationStatusHistorySelect);
	}
	private id() {
		return `0190a1b2-0000-7000-8000-${String(++this.seq).padStart(12, '0')}`;
	}
	async paginate(request: Parameters<IQuotationRepository['paginate']>[0]) {
		const data = this.rows.filter(
			(row) =>
				(!request.excludeSuperseded || row.status !== 'superseded') &&
				(!request.createdBy || row.createdBy === request.createdBy || (request.includeWon && row.status === 'won')),
		);
		return { meta: { page: 1, limit: 20, total: data.length, totalPages: 1 }, data };
	}
	async listSentForFollowUp() {
		return this.rows.filter((row) => row.status === 'sent');
	}
	async findById(id: string) {
		return this.rows.find((row) => row.id === id) ?? null;
	}
	async findItems(id: string) {
		return this.items.get(id) ?? [];
	}
	async findSections(id: string) {
		return this.sections.get(id) ?? [];
	}
	/** Same shape the Drizzle repository writes: section rows plus lines numbered over the whole SPH. */
	private store(quotationId: string, sections: TQuotationSectionData[]) {
		const rows: TQuotationSectionSelect[] = [];
		const items: TQuotationItemSelect[] = [];
		for (const [index, section] of sections.entries()) {
			const row = { id: this.id(), quotationId, title: section.title, sortOrder: index } as TQuotationSectionSelect;
			rows.push(row);
			for (const item of section.items) {
				items.push({ ...item, id: this.id(), quotationId, sectionId: row.id, sortOrder: items.length } as TQuotationItemSelect);
			}
		}
		this.sections.set(quotationId, rows);
		this.items.set(quotationId, items);
	}
	async findRevisions(baseCode: string) {
		return this.rows.filter((row) => row.baseCode === baseCode).sort((a, b) => a.revision - b.revision);
	}
	async findHistory(id: string) {
		return this.history.filter((entry) => entry.quotationId === id);
	}
	async create(header: Parameters<IQuotationRepository['create']>[0], sections: Parameters<IQuotationRepository['create']>[1]) {
		const row = {
			...header,
			id: this.id(),
			baseCode: header.code,
			revision: 0,
			previousRevisionId: null,
			status: 'draft',
		} as TQuotationSelect;
		this.rows.push(row);
		this.store(row.id, sections);
		this.log(row.id, null, 'draft', header.createdBy);
		return row;
	}
	async replaceDraft(id: string, header: Parameters<IQuotationRepository['replaceDraft']>[1], sections: Parameters<IQuotationRepository['replaceDraft']>[2]) {
		const row = await this.findById(id);
		if (!row || row.status !== 'draft') return null;
		Object.assign(row, header);
		this.store(id, sections);
		return row;
	}
	async transition(
		id: string,
		from: readonly QuotationStatus[],
		to: QuotationStatus,
		patch: object,
		actor: { userId: string; inTx?: (tx: never, row: never) => Promise<void> },
	) {
		const row = await this.findById(id);
		if (!row || !from.includes(row.status)) return null;
		this.log(id, row.status, to, actor.userId);
		const updated = Object.assign(row, patch, { status: to });
		await actor.inTx?.('tx' as never, updated as never);
		return updated;
	}
	async createRevision(id: string, from: readonly QuotationStatus[], actorUserId: string) {
		const old = await this.findById(id);
		if (!old || !from.includes(old.status)) return null;
		this.log(id, old.status, 'superseded', actorUserId);
		old.status = 'superseded';
		const revision = Math.max(...(await this.findRevisions(old.baseCode)).map((r) => r.revision)) + 1;
		const row = {
			...old,
			id: this.id(),
			code: `${old.baseCode}-R${revision}`,
			revision,
			previousRevisionId: old.id,
			status: 'draft',
			approvedBy: null,
			approvedAt: null,
			rejectedReason: null,
			lostReason: null,
			lostNote: null,
		} as TQuotationSelect;
		this.rows.push(row);
		this.store(row.id, copySections(this.sections.get(id) ?? [], this.items.get(id) ?? []));
		this.log(row.id, null, 'draft', actorUserId);
		return row;
	}
}

const customer = {
	id: CUSTOMER,
	code: 'PT-MAJU',
	name: 'PT Maju',
	customerType: 'company',
	email: 'a@maju.id',
	phone: null,
	whatsapp: '0812',
	taxId: '0123456789012345',
	addressLine: 'Jl. Merdeka 1',
	postalCode: '10110',
	status: 'active',
};

let repo: FakeQuotations;
let leadNoted: string[];
/** Registry calls made by the service (ERP-0044). */
let registered: { code: string; sourceId: string }[];
let voided: string[];
let service: QuotationService;

const sales: TQuotationContext = { actorUserId: 'sales-1', canViewAll: false, canViewDeals: false };
const sales2: TQuotationContext = { actorUserId: 'sales-2', canViewAll: false, canViewDeals: false };
const manager: TQuotationContext = { actorUserId: 'manager', canViewAll: true, canViewDeals: true };
const finance: TQuotationContext = { actorUserId: 'finance', canViewAll: false, canViewDeals: true };

/** `lines` is shorthand for one untitled section holding them (DB-11-1). */
function body(overrides: Record<string, unknown> = {}) {
	const { lines, ...rest } = overrides;
	return quotationBodySchema.parse({
		customerId: CUSTOMER,
		title: 'Penawaran swing gate',
		// FU3: required; far enough ahead to never expire in a test.
		validUntil: '2099-12-31',
		sections: [{ title: '', items: lines ?? [{ itemType: 'product', itemId: ITEM, quantity: 2 }] }],
		...rest,
	});
}

let followUps: { topic: string; data: Record<string, unknown>; dedupeKey?: string }[] = [];
/** ERP-0067: sent quotations queued for their PDF + `quotation.sent`. */
let sentJobs: string[] = [];

beforeEach(() => {
	followUps = [];
	repo = new FakeQuotations();
	leadNoted = [];
	registered = [];
	voided = [];
	service = new QuotationService(
		repo,
		{
			getActiveCustomer: async (id: string) => (id === CUSTOMER ? (customer as never) : null),
			getActiveCompany: async (id: string) => (id === CONTACT ? ({ id, name: 'PT Maju' } as never) : null),
			getSnapshot: async () => ({ code: 'PT-MAJU', name: 'PT Maju', type: 'company', email: 'a@maju.id', phone: null, whatsapp: '0812', taxId: '0123456789012345', addressLine: 'Jl. Merdeka 1', postalCode: '10110' }),
		},
		{
			noteQuotation: async (id: string) => {
				leadNoted.push(id);
				return id === LEAD;
			},
		},
		{
			productsById: async (ids: string[]) =>
				new Map(
					(ids.includes(ITEM)
					? ([
							{
								id: ITEM,
								productKind: 'product',
								isActive: true,
								sku: 'SG-01',
								name: 'Swing gate',
								specification: 'Stainless 304',
								unitLabel: 'unit',
								sellingPrice: 1_500_000_000,
								imageObjectKey: 'inventory/items/sg/photo.png',
							},
						] as never[])
					: []
					).map((item: { id: string }) => [item.id, item] as const),
				) as never,
		},
		{ next: async () => '1376/QT/IMS/XI/26' },
		{ getUser: async (id: string) => ({ id, name: `User ${id}` }) as never },
		{ presignGet: (key: string) => `https://files.test/${key}` },
		{ findLiveByQuotation: async () => null },
		{
			// ERP-0044: the registry is asserted through `registered` / `voided`.
			register: async (input) => {
				registered.push(input);
				return {} as never;
			},
			voidBySource: async (module, sourceType, sourceId) => {
				voided.push(`${module}/${sourceType}/${sourceId}`);
				return 1;
			},
		},
		{
			publish: async (topic: string, _aggregate: unknown, data: Record<string, unknown>, options?: { dedupeKey?: string }) => {
				followUps.push({ topic, data, dedupeKey: options?.dedupeKey });
				return {} as never;
			},
		} as never,
		{
			enqueue: async (id: string) => {
				sentJobs.push(id);
			},
		},
	);
	sentJobs = [];
});

describe('money rules', () => {
	test('11% VAT on the tax base, half-up, integer minor units', () => {
		const totals = computeTotals(
			[{ quantity: '3', unitPrice: 333_33, discountAmount: 0 }],
			{ enabled: true, rateBps: 1100 },
		);
		expect(totals.subtotal).toBe(999_99);
		expect(totals.taxTotal).toBe(110_00); // 10999.89 → 11000 (half-up)
		expect(totals.grandTotal).toBe(1_109_99);
	});

	test('fractional quantities (3 decimals) round half-up; huge values stay exact', () => {
		expect(quantityTimesPrice('12.5', 10_001)).toBe(125_013); // 125012.5 → 125013
		expect(quantityTimesPrice('0.001', 500)).toBe(1); // 0.5 → 1
		expect(quantityTimesPrice('1000000', 9_000_000_000)).toBe(9_000_000_000_000_000);
		expect(() => quantityTimesPrice('1.2345', 1)).toThrow(RangeError);
	});

	test('quantity with more than three decimals or zero is a 400 at the contract', () => {
		expect(() => body({ lines: [{ itemType: 'product', itemId: ITEM, quantity: '1.2345' }] })).toThrow();
		expect(() => body({ lines: [{ itemType: 'product', itemId: ITEM, quantity: 0 }] })).toThrow();
		expect(() => body({ lines: [] })).toThrow();
		expect(() => body({ lines: [{ name: 'Jasa', quantity: 1 }] })).toThrow(); // custom line needs unit + price
	});
});

describe('create', () => {
	test('numbers, snapshots the customer and item, totals with default 11% VAT', async () => {
		const created = await service.create(sales, body());
		expect(created.code).toBe('1376/QT/IMS/XI/26');
		expect(created.status).toBe('draft');
		expect(created.customerSnapshot.name).toBe('PT Maju');
		expect(created.vatRateBps).toBe(1100);
		expect(created.subtotal).toBe(3_000_000_000);
		expect(created.taxTotal).toBe(330_000_000);
		expect(created.grandTotal).toBe(3_330_000_000);
		const [line] = await repo.findItems(created.id);
		expect(line).toMatchObject({
			sku: 'SG-01',
			name: 'Swing gate',
			unit: 'unit',
			quantity: '2',
			lineTotal: 3_000_000_000,
			imageObjectKey: 'inventory/items/sg/photo.png',
		});
		const [shown] = (await service.get(sales, created.id)).sections[0]!.items;
		expect(shown!.imageUrl).toBe('https://files.test/inventory/items/sg/photo.png');
		expect(repo.history.map((h) => h.toStatus)).toEqual(['draft']);
		// ERP-0044: the registry row shares the business code and source id.
		expect(registered).toEqual([
			expect.objectContaining({
				code: '1376/QT/IMS/XI/26',
				documentType: 'quotation',
				module: 'sale',
				sourceType: 'quotation',
				sourceId: created.id,
			}),
		]);
	});

	test('VAT off, custom line, per-line discount; attention defaults to the customer person', async () => {
		const created = await service.create(
			sales,
			body({
				vatEnabled: false,
				companyId: CONTACT,
				lines: [{ name: 'Jasa instalasi', unit: 'paket', quantity: '1.5', unitPrice: 200_000_00, discountAmount: 10_000_00 }],
			}),
		);
		expect(created.attention).toBe('PT Maju');
		expect(created.vatRateBps).toBe(0);
		expect(created.taxTotal).toBe(0);
		expect(created.grandTotal).toBe(290_000_00);
	});

	test('rejects an inactive customer, an inactive company, an unknown item and an oversized discount', async () => {
		await expect(service.create(sales, body({ customerId: INACTIVE }))).rejects.toBeInstanceOf(
			QuotationCustomerUnavailableError,
		);
		await expect(service.create(sales, body({ companyId: INACTIVE }))).rejects.toBeInstanceOf(
			QuotationCustomerUnavailableError,
		);
		await expect(
			service.create(sales, body({ lines: [{ itemType: 'product', itemId: INACTIVE, quantity: 1 }] })),
		).rejects.toBeInstanceOf(QuotationItemUnavailableError);
		// BE-9-1: the id must be an item of the catalog named by itemType.
		await expect(
			service.create(sales, body({ lines: [{ itemType: 'component', itemId: ITEM, quantity: 1 }] })),
		).rejects.toBeInstanceOf(QuotationItemUnavailableError);
		expect(() => body({ lines: [{ itemId: ITEM, quantity: 1 }] })).toThrow();
		await expect(
			service.create(sales, body({ lines: [{ itemType: 'product', itemId: ITEM, quantity: 1, discountAmount: 2_000_000_000 }] })),
		).rejects.toBeInstanceOf(QuotationDiscountTooLargeError);
		expect(repo.rows).toHaveLength(0);
	});

	test('a lead is noted (moves to "quotation" in CRM); an unknown lead is refused', async () => {
		await service.create(sales, body({ leadId: LEAD }));
		expect(leadNoted).toEqual([LEAD]);
		await expect(service.create(sales, body({ leadId: INACTIVE }))).rejects.toBeInstanceOf(
			QuotationLeadNotFoundError,
		);
	});

	test('the payment schedule fills the printed Payment line; an explicit one wins', async () => {
		const schedule = [
			{ label: 'DP', percentBps: 3000 },
			{ label: 'Siap Kirim', percentBps: 4000 },
			{ label: 'Terpasang', percentBps: 3000 },
		];
		const derived = await service.create(sales, body({ paymentSchedule: schedule }));
		expect(derived.paymentTerms).toBe('DP 30% - Siap Kirim 40% - Terpasang 30%');
		const explicit = await service.create(sales, body({ paymentSchedule: schedule, paymentTerms: 'DP 50% - 50% BAST' }));
		expect(explicit.paymentTerms).toBe('DP 50% - 50% BAST');
		expect(() => body({ paymentSchedule: [{ label: 'DP', percentBps: 5000 }] })).toThrow();
	});
});

describe('visibility (same rule as leads)', () => {
	test("sales sees only own SPH; another salesperson's SPH is 404 for read and actions", async () => {
		const mine = await service.create(sales, body());
		expect((await service.list(sales2, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data).toHaveLength(0);
		await expect(service.get(sales2, mine.id)).rejects.toBeInstanceOf(QuotationNotFoundError);
		await expect(service.submit(sales2, mine.id)).rejects.toBeInstanceOf(QuotationNotFoundError);
		expect((await service.list(manager, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data).toHaveLength(1);
	});

	test('billing staff see won SPHs and their earlier revisions only', async () => {
		const quotation = await service.create(sales, body());
		await expect(service.get(finance, quotation.id)).rejects.toBeInstanceOf(QuotationNotFoundError);
		await service.submit(sales, quotation.id);
		await service.decide(manager, quotation.id, { decision: 'reject', reason: 'Harga' });
		const revision = await service.revise(sales, quotation.id);
		repo.rows.find((row) => row.id === revision.id)!.status = 'won'; // set by the sales order (3d)
		expect((await service.get(finance, revision.id)).status).toBe('won');
		expect((await service.get(finance, quotation.id)).status).toBe('superseded');
	});
});

describe('workflow and separation of duties', () => {
	test('draft → submitted → approved → sent; edits only while draft; history is recorded', async () => {
		const quotation = await service.create(sales, body());
		await service.update(sales, quotation.id, body({ title: 'Penawaran revisi judul' }));
		await service.submit(sales, quotation.id);
		await expect(service.update(sales, quotation.id, body())).rejects.toBeInstanceOf(QuotationStateError);
		await expect(service.submit(sales, quotation.id)).rejects.toBeInstanceOf(QuotationStateError);
		await expect(service.markSent(sales, quotation.id)).rejects.toBeInstanceOf(QuotationStateError);
		const approved = await service.decide(manager, quotation.id, { decision: 'approve' });
		expect(approved.approvedBy).toBe('manager');
		const sent = await service.markSent(sales, quotation.id);
		expect(sent.sentBy).toBe('sales-1');
		expect(sentJobs).toEqual([quotation.id]);
		const detail = await service.get(sales, quotation.id);
		expect(detail.history.map((h) => h.toStatus)).toEqual(['draft', 'submitted', 'approved', 'sent']);
		expect(detail.approver?.name).toBe('User manager');
	});

	test('the creator can never decide their own SPH, even as a manager', async () => {
		const own = await service.create(manager, body());
		await service.submit(manager, own.id);
		await expect(service.decide(manager, own.id, { decision: 'approve' })).rejects.toBeInstanceOf(
			QuotationSelfApprovalError,
		);
		await expect(service.decide(manager, own.id, { decision: 'reject', reason: 'x' })).rejects.toBeInstanceOf(
			QuotationSelfApprovalError,
		);
	});
});

describe('status events for webhooks (ADR-0034 Q33)', () => {
	test('submit, approve and lost publish their topic with code, revision, customer and totals', async () => {
		const quotation = await service.create(sales, body());
		await service.submit(sales, quotation.id);
		await service.decide(manager, quotation.id, { decision: 'approve' });
		await service.markLost(sales, quotation.id, { reason: 'price', note: 'Terlalu mahal' });
		const status = followUps.filter((event) => event.topic.startsWith('quotation.') && event.topic !== 'quotation.follow_up_due');
		expect(status.map((event) => event.topic)).toEqual(['quotation.submitted', 'quotation.approved', 'quotation.lost']);
		expect(status[0]!.data).toMatchObject({ code: quotation.code, revision: 0, status: 'submitted', customer: { id: quotation.customerId } });
		expect(status[0]!.data.totals).toMatchObject({ grandTotal: quotation.grandTotal });
		expect(status[2]!.data).toMatchObject({ status: 'lost', lostReason: 'price' });
		expect(JSON.stringify(status)).not.toMatch(/cost|margin|purchasePrice/i);
	});

	test('a rejection publishes nothing', async () => {
		const quotation = await service.create(sales, body());
		await service.submit(sales, quotation.id);
		const before = followUps.length;
		await service.decide(manager, quotation.id, { decision: 'reject', reason: 'x' });
		expect(followUps.length).toBe(before);
	});
});

describe('lost ("Batal") and revisions', () => {
	test('any open SPH can be lost with a reason; "other" needs a note; closed ones cannot', async () => {
		const quotation = await service.create(sales, body());
		expect(() => quotationLostSchema.parse({ reason: 'other' })).toThrow();
		const lost = await service.markLost(sales, quotation.id, { reason: 'price', note: 'Terlalu mahal' });
		expect(lost).toMatchObject({ status: 'lost', lostReason: 'price', closedBy: 'sales-1' });
		// ERP-0044: the registry copy of a lost SPH is voided.
		expect(voided).toEqual([`sale/quotation/${quotation.id}`]);
		await expect(service.markLost(sales, quotation.id, { reason: 'price' })).rejects.toBeInstanceOf(
			QuotationStateError,
		);
	});

	test('each revision keeps the base number and needs approval again; a lost SPH can be revised', async () => {
		const quotation = await service.create(sales, body());
		await expect(service.revise(sales, quotation.id)).rejects.toBeInstanceOf(QuotationStateError); // draft
		await service.markLost(sales, quotation.id, { reason: 'no_response' });
		const r1 = await service.revise(sales, quotation.id);
		expect(r1).toMatchObject({ code: '1376/QT/IMS/XI/26-R1', revision: 1, status: 'draft', createdBy: 'sales-1' });
		await expect(service.revise(sales, quotation.id)).rejects.toBeInstanceOf(QuotationStateError); // superseded
		await service.submit(sales, r1.id);
		const r2 = await service.revise(sales, r1.id);
		expect(r2.code).toBe('1376/QT/IMS/XI/26-R2');
		expect((await service.get(sales, r2.id)).revisions.map((r) => r.status)).toEqual([
			'superseded',
			'superseded',
			'draft',
		]);
		expect((await service.list(sales, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data.map((r) => r.id)).toEqual([r2.id]);
	});

	test('an API key cannot revise an approved or sent SPH; staff can (ADR-0034 BE-5-4)', async () => {
		const quotation = await service.create(sales, body());
		await service.submit(sales, quotation.id);
		await service.decide(manager, quotation.id, { decision: 'approve' });
		await expect(service.revise({ ...sales, viaApiKey: true }, quotation.id)).rejects.toBeInstanceOf(QuotationStateError);
		expect((await service.revise(sales, quotation.id)).revision).toBe(1);
	});

	test('a won SPH (has its sales order) cannot be revised', async () => {
		const quotation = await service.create(sales, body());
		repo.rows[0]!.status = 'won';
		await expect(service.revise(sales, quotation.id)).rejects.toBeInstanceOf(QuotationStateError);
	});
});

describe('validity (expiry is shown, never a status)', () => {
	test('valid through 23:59:59.999 WIB of the valid-until date', () => {
		const end = quotationExpiresAt('2026-11-30')!;
		expect(end).toBe(endOfBusinessDate('2026-11-30'));
		expect(new Date(end).toISOString()).toBe('2026-11-30T16:59:59.999Z');
		expect(isQuotationExpired('sent', end, end)).toBe(false);
		expect(isQuotationExpired('sent', end, end + 1)).toBe(true);
		expect(isQuotationExpired('lost', end, end + 1)).toBe(false);
		expect(quotationExpiresAt(null)).toBeNull();
	});

	test('valid until before the quotation date is a 400; the API returns expiresAt and expired', async () => {
		expect(() => body({ quotationDate: '2026-11-10', validUntil: '2026-11-09' })).toThrow();
		const quotation = await service.create(sales, body({ quotationDate: '2020-01-01', validUntil: '2020-01-31' }));
		const detail = await service.get(sales, quotation.id);
		expect(detail.expired).toBe(true);
		expect(detail.status).toBe('draft');
	});
});

describe('follow-up reminders (ERP-0066)', () => {
	const sent = (code: string, sentAt: string, validUntil: string | null, status = 'sent') =>
		({ id: `q-${code}`, code, title: 'Swing gate', status, sentAt: new Date(sentAt), validUntil, createdBy: 'sales-1', customerId: CUSTOMER, customerSnapshot: { name: 'PT Contoh' }, grandTotal: 100, currencyCode: 'IDR' }) as unknown as TQuotationSelect;

	test('3 and 7 days after sending, and 2 days before validity ends; to the creator', async () => {
		repo.rows = [
			sent('A', '2026-11-13T03:00:00Z', '2026-12-31'), // 3 days
			sent('B', '2026-11-09T03:00:00Z', null), // 7 days
			sent('C', '2026-11-15T03:00:00Z', '2026-11-18'), // 1 day, expiring in 2
			sent('D', '2026-11-15T03:00:00Z', '2026-12-31'), // nothing yet
			sent('E', '2026-11-01T03:00:00Z', '2026-11-17', 'won'), // answered: never listed
		];
		const result = await service.publishFollowUpNotices(new Date('2026-11-16T01:00:00Z'));
		expect(result).toEqual({ processed: 3, skipped: 0 });
		expect(followUps.map((event) => [event.data.code, event.data.stage, event.dedupeKey])).toEqual([
			['A', 'sent_3d', 'quotation.follow_up_due:q-A:sent_3d'],
			['B', 'sent_7d', 'quotation.follow_up_due:q-B:sent_7d'],
			['C', 'expiring', 'quotation.follow_up_due:q-C:expiring'],
		]);
		expect(followUps[0]?.data.owner).toMatchObject({ userId: 'sales-1', name: 'User sales-1' });
	});

	test('a run after a long gap sends only the 7-day stage, not both', async () => {
		repo.rows = [sent('F', '2026-11-01T03:00:00Z', null)];
		await service.publishFollowUpNotices(new Date('2026-11-16T01:00:00Z'));
		expect(followUps.map((event) => event.data.stage)).toEqual(['sent_7d']);
	});
});

/** P7-3: hands a hand-built service the audit writer and runner the container injects. */
function arm<T extends object>(service: T, withRunner = false): AuditWriterDouble {
	const audit = new AuditWriterDouble();
	Object.assign(service, { audit }, withRunner ? { transactions: { run: async (work: (tx: unknown) => Promise<unknown>) => work('tx') } } : {});
	return audit;
}

describe('K1 maker-checker on quotations (P7-3)', () => {
	test('the owner approves their own SPH, audited as self-approved; a sales manager cannot', async () => {
		const audit = arm(service);
		const owner: TQuotationContext = { ...manager, roles: ['owner'] };
		const own = await service.create(owner, body());
		await service.submit(owner, own.id);
		const approved = await service.decide(owner, own.id, { decision: 'approve' });
		expect(approved.status).toBe('approved');
		expect(audit.txEntries.map(({ entry }) => [entry.action, entry.targetType, entry.meta?.self_approved])).toEqual([
			['quotation.approved', 'quotation', true],
		]);
		const salesManager: TQuotationContext = { ...manager, roles: ['sales'] };
		const second = await service.create(salesManager, body());
		await service.submit(salesManager, second.id);
		await expect(service.decide(salesManager, second.id, { decision: 'approve' })).rejects.toBeInstanceOf(QuotationSelfApprovalError);
	});
});

describe('PH-SPH: valid until and the master VAT rate (FU3, OC4)', () => {
	const inOrg: TQuotationContext = { ...sales, organizationId: 'org-1' };
	const withMaster = (rate: string | null) =>
		Object.assign(service, { taxes: { taxInForce: async () => (rate === null ? null : { id: 'ppn', code: 'PPN', taxType: 'vat', rate }) } });

	test('valid until is required and cannot be before the quotation date', () => {
		expect(() => quotationBodySchema.parse({ customerId: CUSTOMER, title: 'X', sections: [{ title: '', items: [{ itemType: 'product', itemId: ITEM, quantity: 1 }] }] })).toThrow();
		expect(() => body({ quotationDate: '2026-11-29', validUntil: '2026-11-28' })).toThrow();
		expect(body({ quotationDate: '2026-11-29', validUntil: '2026-12-13' }).validUntil).toBe('2026-12-13');
	});

	test('the VAT rate comes from the dated tax master', async () => {
		withMaster('12.0000');
		const quotation = await service.create(inOrg, body());
		expect(quotation).toMatchObject({ vatRateBps: 1200, vatRateReason: null });
		expect(await service.masterVatRate('org-1', '2026-11-29')).toEqual({ rateBps: 1200, fromMaster: true });
	});

	test('a different rate needs a reason, which is kept on the document', async () => {
		withMaster('11.0000');
		await expect(service.create(inOrg, body({ vatRateBps: 1000 }))).rejects.toMatchObject({
			key: 'sales.quotationVatReason',
			params: { percent: '11' },
		});
		const excepted = await service.create(inOrg, body({ vatRateBps: 1000, vatRateReason: 'Fasilitas PPN DTP proyek pemerintah' }));
		expect(excepted).toMatchObject({ vatRateBps: 1000, vatRateReason: 'Fasilitas PPN DTP proyek pemerintah' });
		// The master rate sent explicitly with a reason keeps no reason.
		expect(await service.create(inOrg, body({ vatRateBps: 1100, vatRateReason: 'tidak perlu' }))).toMatchObject({ vatRateReason: null });
	});

	test('without a master rate the standard rate applies', async () => {
		withMaster(null);
		expect(await service.masterVatRate('org-1')).toEqual({ rateBps: 1100, fromMaster: false });
		expect(await service.create(inOrg, body())).toMatchObject({ vatRateBps: 1100 });
	});
});

describe('BE-3-6 project kind and the project a renewal joins (ERP-0328)', () => {
	const PROJECT = '0190a1b2-0000-7000-8000-0000000000b1';
	const OTHER_CUSTOMERS = '0190a1b2-0000-7000-8000-0000000000b2';
	beforeEach(() => {
		// The project contract double: PROJECT belongs to CUSTOMER, the other one does not.
		(service as unknown as { projects: unknown }).projects = {
			assertProjectOfCustomer: async (projectId: string, customerId: string | null) => {
				if (projectId !== PROJECT || customerId !== CUSTOMER) throw new ProjectNotJoinableError();
				return { id: PROJECT, code: 'PRJ-1', stage: 'preparation', kind: 'with_installation' };
			},
			badge: async (id: string | null | undefined) => (id === PROJECT ? { id: PROJECT, code: 'PRJ-1', stage: 'preparation', kind: 'with_installation' } : null),
		};
	});

	test('the kind defaults to with_installation and is stored as chosen', async () => {
		expect((await service.create(sales, body())).projectKind).toBe('with_installation');
		expect((await service.create(sales, body({ projectKind: 'without_installation' }))).projectKind).toBe('without_installation');
		expect(() => body({ projectKind: 'goods' })).toThrow();
	});

	test('an SPH may name a live project of the same customer; another customer is refused', async () => {
		const renewal = await service.create(sales, body({ projectId: PROJECT }));
		expect(renewal.projectId).toBe(PROJECT);
		expect((await service.get(sales, renewal.id)).project).toMatchObject({ id: PROJECT, code: 'PRJ-1' });
		await expect(service.create(sales, body({ projectId: OTHER_CUSTOMERS }))).rejects.toBeInstanceOf(ProjectNotJoinableError);
		await expect(service.update(sales, renewal.id, body({ projectId: OTHER_CUSTOMERS }))).rejects.toBeInstanceOf(ProjectNotJoinableError);
		// Clearing it means the order creates a new project.
		expect((await service.update(sales, renewal.id, body({ projectId: null }))).projectId).toBeNull();
	});
});

describe('DB-11-1 / BE-12-1 sections, line note and net discount (ERP-0329)', () => {
	const custom = (name: string, quantity: string, unitPrice: number, extra: Record<string, unknown> = {}) => ({
		name,
		unit: 'unit',
		quantity,
		unitPrice,
		...extra,
	});
	/** Rp 3.400 of lines in two titled sections, one line discount of Rp 100 and a note. */
	const parkingSections = [
		{
			title: 'POS MASUK MOBIL & MOTOR',
			items: [
				custom('Barrier gate', '2', 1_000_00),
				custom('Loop detector', '1', 500_00, { discountAmount: 100_00, note: 'optional' }),
			],
		},
		{ title: 'SOFTWARE PARKING SYSTEM', items: [custom('Lisensi', '1', 1_000_00, { note: 'setup, termination, configuration' })] },
	];

	test('totals: section totals, sub total, net discount on the sub total, VAT on the total after discount', async () => {
		const created = await service.create(sales, body({ sections: parkingSections, netDiscountRateBps: 500 }));
		// Stored cache: gross before any discount; discounts = line discounts + net discount.
		expect(created.subtotal).toBe(3_500_00);
		expect(created.netDiscountRateBps).toBe(500);
		expect(created.netDiscountAmount).toBe(170_00); // 5% of Rp 3.400
		expect(created.discountTotal).toBe(270_00);
		expect(created.taxTotal).toBe(355_30); // 11% of Rp 3.230
		expect(created.grandTotal).toBe(3_585_30);

		const detail = await service.get(sales, created.id);
		expect(detail.sectionsSubtotal).toBe(3_400_00);
		expect(detail.totalAfterDiscount).toBe(3_230_00);
		expect(detail.sections.map((section) => [section.title, section.total, section.items.length])).toEqual([
			['POS MASUK MOBIL & MOTOR', 2_400_00, 2],
			['SOFTWARE PARKING SYSTEM', 1_000_00, 1],
		]);
		expect(detail.sections[0]!.items[1]).toMatchObject({ name: 'Loop detector', note: 'optional', lineTotal: 400_00 });
		// One sort order over the whole SPH, in print order.
		expect(detail.sections.flatMap((section) => section.items.map((item) => item.sortOrder))).toEqual([0, 1, 2]);
	});

	test('a quotation without titles is one untitled section; no net discount by default', async () => {
		const created = await service.create(sales, body());
		const detail = await service.get(sales, created.id);
		expect(detail.sections).toHaveLength(1);
		expect(detail.sections[0]!.title).toBe('');
		expect(created.netDiscountRateBps).toBe(0);
		expect(created.netDiscountAmount).toBe(0);
		expect(detail.totalAfterDiscount).toBe(created.subtotal);
	});

	test('sections follow sortOrder, then their position', async () => {
		const created = await service.create(
			sales,
			body({
				sections: [
					{ title: 'B', sortOrder: 1, items: [custom('Kedua', '1', 100)] },
					{ title: 'A', sortOrder: 0, items: [custom('Pertama', '1', 100)] },
				],
			}),
		);
		const detail = await service.get(sales, created.id);
		expect(detail.sections.map((section) => section.title)).toEqual(['A', 'B']);
		expect(detail.sections[0]!.items[0]!.name).toBe('Pertama');
	});

	test('net discount rounds half-even to the sen, once on the sub total', () => {
		const one = (unitPrice: number) => [{ quantity: '1', unitPrice, discountAmount: 0 }];
		const off = { enabled: false, rateBps: 0 };
		expect(computeTotals(one(25), off, 1000).netDiscountAmount).toBe(2); // 2.5 → 2 (even)
		expect(computeTotals(one(35), off, 1000).netDiscountAmount).toBe(4); // 3.5 → 4 (even)
		expect(computeTotals(one(36), off, 1000).netDiscountAmount).toBe(4); // 3.6 → 4
		// Not per line: three lines of 5 sen at 10% are one 1.5 → 2, not 3 × 0.5 → 0.
		const three = [1, 2, 3].map(() => ({ quantity: '1', unitPrice: 5, discountAmount: 0 }));
		expect(computeTotals(three, off, 1000).netDiscountAmount).toBe(2);
		expect(computeTotals(one(10_000), off, 10_000)).toMatchObject({ netDiscountAmount: 10_000, grandTotal: 0 });
	});

	test('the net discount rate is 0–10000 whole basis points', async () => {
		expect(() => body({ netDiscountRateBps: 10_001 })).toThrow();
		expect(() => body({ netDiscountRateBps: -1 })).toThrow();
		expect(() => body({ netDiscountRateBps: 12.5 })).toThrow();
		expect(body({ netDiscountRateBps: 10_000 }).netDiscountRateBps).toBe(10_000);
		// The service guards callers that skip the contract.
		await expect(service.create(sales, { ...body(), netDiscountRateBps: 20_000 })).rejects.toMatchObject({
			key: 'sales.quotationNetDiscountRate',
			status: 422,
		});
		expect(repo.rows).toHaveLength(0);
	});

	test('the contract: sections replace the flat lines; notes up to 200 characters; at most 200 lines', () => {
		expect(() =>
			quotationBodySchema.parse({ customerId: CUSTOMER, title: 'X', validUntil: '2099-12-31', lines: [{ itemType: 'product', itemId: ITEM, quantity: 1 }] }),
		).toThrow();
		expect(() => body({ sections: [] })).toThrow();
		expect(() => body({ sections: [{ title: 'Kosong', items: [] }] })).toThrow();
		expect(() => body({ lines: [custom('X', '1', 1, { note: 'x'.repeat(201) })] })).toThrow();
		expect(body({ lines: [custom('X', '1', 1, { note: '  ' })] }).sections[0]!.items[0]!.note).toBeNull();
		const many = Array.from({ length: 101 }, (_, i) => custom(`L${i}`, '1', 1));
		expect(() => body({ sections: [{ title: 'A', items: many }, { title: 'B', items: many }] })).toThrow();
	});

	test('a revision copies the sections, titles, lines and notes', async () => {
		const created = await service.create(sales, body({ sections: parkingSections, netDiscountRateBps: 500 }));
		await service.submit(sales, created.id);
		const revision = await service.revise(sales, created.id);
		const [before, after] = await Promise.all([service.get(manager, created.id), service.get(sales, revision.id)]);
		const shape = (detail: typeof before) =>
			detail.sections.map((section) => ({
				title: section.title,
				total: section.total,
				items: section.items.map(({ name, note, lineTotal }) => ({ name, note, lineTotal })),
			}));
		expect(shape(after)).toEqual(shape(before));
		expect(after.sections[0]!.id).not.toBe(before.sections[0]!.id);
		expect(after.netDiscountRateBps).toBe(500);
		expect(after.netDiscountAmount).toBe(170_00);
	});

	test('copySections strips row columns and keeps each line under its section', () => {
		const sections = [
			{ id: 's1', quotationId: 'q', title: 'A', sortOrder: 0 },
			{ id: 's2', quotationId: 'q', title: 'B', sortOrder: 1 },
		] as TQuotationSectionSelect[];
		const items = [
			{ id: 'i1', quotationId: 'q', sectionId: 's2', sortOrder: 1, name: 'Dua', note: null },
			{ id: 'i0', quotationId: 'q', sectionId: 's1', sortOrder: 0, name: 'Satu', note: 'optional' },
		] as unknown as TQuotationItemSelect[];
		expect(copySections(sections, items)).toEqual([
			{ title: 'A', items: [{ name: 'Satu', note: 'optional' }] },
			{ title: 'B', items: [{ name: 'Dua', note: null }] },
		] as never);
	});
});
