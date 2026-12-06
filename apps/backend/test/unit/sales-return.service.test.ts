/**
 * Sales returns (ERP-0065): a return comes from one shipped delivery note,
 * only for stock lines, never takes more than is left on the delivery line
 * after live returns, names that line's serials, is approved by someone
 * else, and on receiving books `return_in` at the delivery cost, brings the
 * serial units back `in_stock` or `damaged` per line and releases the
 * order quantity — or nothing at all.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import { AuditWriterDouble } from '../helpers/audit-writer-double';
import type {
	ReturnStatus,
	TDeliveryNoteItemSelect,
	TReturnItemSelect,
	TReturnSelect,
} from '@drizzle/schemas/sale.schema';
import { quantityToMilli } from '@utils/money.util';
import { salesReturnBodySchema } from '../../src/app/sale/contracts/sales-return.contract';
import type { ISalesReturnRepository, TReturnedOnDeliveryLine } from '../../src/app/sale/contracts/sales-return.repository.interface';
import {
	SalesReturnDeliveryError,
	SalesReturnSelfApprovalError,
	SalesReturnStateError,
} from '../../src/app/sale/errors/sales-return.errors';
import { SalesReturnService } from '../../src/app/sale/services/sales-return.service';

const CREATOR = 'user-sales';
const APPROVER = 'user-manager';
const WAREHOUSE = '0190a1b2-0000-7000-8000-0000000000f1';
const BIN_DAMAGED = '0190a1b2-0000-7000-8000-0000000000f2';
const NOTE = '0190a1b2-0000-7000-8000-0000000000e1';
const ORDER = '0190a1b2-0000-7000-8000-0000000000d1';
const CABLE_LINE = '0190a1b2-0000-7000-8000-0000000000c1';
const READER_LINE = '0190a1b2-0000-7000-8000-0000000000c2';
const SERVICE_LINE = '0190a1b2-0000-7000-8000-0000000000c3';
const CABLE = '0190a1b2-0000-7000-8000-0000000000b1';
const READER = '0190a1b2-0000-7000-8000-0000000000b2';
const SERVICE = '0190a1b2-0000-7000-8000-0000000000b3';

const noteLine = (id: string, productId: string, quantity: string, unitPrice: number, unitCost: number, serials: string[] | null) =>
	({
		id,
		deliveryNoteId: NOTE,
		orderItemId: `${id}-so`,
		productId,
		sku: 'SKU',
		name: productId,
		unit: 'pcs',
		quantity,
		unitPrice,
		unitCost,
		serialNumbers: serials,
		remarks: null,
		movementId: null,
	}) as unknown as TDeliveryNoteItemSelect;

class FakeReturns implements ISalesReturnRepository {
	rows: (TReturnSelect & { items: TReturnItemSelect[] })[] = [];
	async paginate() {
		return { meta: { page: 1, limit: 20, total: 0, totalPages: 0 }, data: [] };
	}
	async findById(id: string) {
		const row = this.rows.find((r) => r.id === id);
		return row ? { ...row, deliveryNoteCode: '0001/SJ/IMS/XI/26', orderCode: 'SO-1', customerName: 'PT Gym' } : null;
	}
	async findItems(id: string) {
		return this.rows.find((r) => r.id === id)?.items ?? [];
	}
	async create(header: Parameters<ISalesReturnRepository['create']>[0], items: Parameters<ISalesReturnRepository['create']>[1]) {
		const id = crypto.randomUUID();
		const row = {
			...header,
			id,
			code: null,
			status: 'draft',
			rejectionReason: null,
			items: items.map((item, index) => ({ ...item, id: `${id}-${index}`, returnId: id, condition: null, binId: null, movementId: null, sortOrder: index })),
		} as unknown as TReturnSelect & { items: TReturnItemSelect[] };
		this.rows.push(row);
		return row;
	}
	async replaceDraft() {
		return null;
	}
	async transition(id: string, from: readonly ReturnStatus[], to: ReturnStatus, patch: object) {
		const row = this.rows.find((r) => r.id === id);
		if (!row || !from.includes(row.status)) return null;
		return Object.assign(row, patch, { status: to });
	}
	async returnedOnLines(ids: string[], statuses: readonly ReturnStatus[], exclude?: string) {
		const map = new Map<string, TReturnedOnDeliveryLine>();
		for (const row of this.rows) {
			if (!statuses.includes(row.status) || row.id === exclude) continue;
			for (const item of row.items) {
				if (!ids.includes(item.deliveryNoteItemId)) continue;
				const current = map.get(item.deliveryNoteItemId) ?? { quantityMilli: 0n, serialNumbers: [] };
				current.quantityMilli += quantityToMilli(item.quantity);
				current.serialNumbers.push(...(item.serialNumbers ?? []));
				map.set(item.deliveryNoteItemId, current);
			}
		}
		return map;
	}
	async claimForReceive(id: string) {
		const row = this.rows.find((r) => r.id === id);
		return row && row.status === 'approved' ? row : null;
	}
	async recordUnits() {}
	async setReceived(productId: string, data: object) {
		for (const row of this.rows) for (const item of row.items) if (item.id === productId) Object.assign(item, data);
	}
}

let returns: FakeReturns;
let noteStatus: string;
let sold: string[];
let movements: { movementType: string; quantity: string; unitCost: number | null | undefined; binId: string | null | undefined; condition?: 'good' | 'damaged' }[];
let released: { orderItemId: string; quantity: string }[];
let reopened: number;
let units: { serial: string; status: string }[];
let events: string[];
let service: SalesReturnService;

beforeEach(() => {
	returns = new FakeReturns();
	noteStatus = 'shipped';
	sold = ['SN-1', 'SN-2'];
	movements = [];
	released = [];
	reopened = 0;
	units = [];
	events = [];
	const lines = [
		noteLine(CABLE_LINE, CABLE, '10.000', 7_500_00, 5_000_00, null),
		noteLine(READER_LINE, READER, '2.000', 2_000_000_00, 1_200_000_00, ['SN-1', 'SN-2']),
		noteLine(SERVICE_LINE, SERVICE, '1.000', 500_000_00, 0, null),
	];
	service = new SalesReturnService(
		returns,
		{
			async findById(id: string) {
				return id === NOTE
					? ({ id: NOTE, code: '0001/SJ/IMS/XI/26', status: noteStatus, orderId: ORDER, customerId: 'customer-1', warehouseId: WAREHOUSE } as never)
					: null;
			},
			async findItems() {
				return lines;
			},
			async paginate() {
				return { meta: { page: 1, limit: 30, total: 0, totalPages: 0 }, data: [] };
			},
		},
		{
			async allocateDelivery(_order: string, input: { orderItemId: string; quantity: string }[]) {
				released.push(...input);
				return { ok: true as const };
			},
			async reopenForReplacement() {
				reopened += 1;
			},
			async findById() {
				return null;
			},
		},
		{
			async postMovement(input: { movementType: string; quantity: string; unitCost?: number | null; binId?: string | null; condition?: 'good' | 'damaged' }) {
				movements.push({ movementType: input.movementType, quantity: input.quantity, unitCost: input.unitCost, binId: input.binId, condition: input.condition });
				return { movement: { id: crypto.randomUUID() } } as never;
			},
			async resolveScope() {
				return { scopeOrganizationId: null } as never;
			},
		},
		{
			async getProduct(id: string) {
				return { id, isSerialized: id === READER, isStockTracked: id !== SERVICE } as never;
			},
		},
		{
			/** ADR-0026: taking units back from a customer is an `inventory` fact. */
			async receiveCustomerUnits(_itemId: string, serials: readonly string[], data: { status: string }) {
				const ok = serials.filter((serial) => sold.includes(serial));
				units.push(...ok.map((serial) => ({ serial, status: data.status })));
				const moved = ok.map((serialNumber) => ({ productUnitId: `pu-${serialNumber}`, componentUnitId: null, serialNumber }));
				return { missing: serials.filter((serial) => !ok.includes(serial)), units: moved };
			},
		},
		{
			async getWarehouse() {
				return { code: 'WH-MAIN', name: 'Main', storages: [{ id: BIN_DAMAGED, code: 'RUSAK', name: 'Barang rusak', isActive: true, deletedAt: null }] } as never;
			},
		},
		{ next: async () => '0001/RTJ/IMS/XI/26' },
		{ run: async (work: (tx: never) => Promise<unknown>) => work({} as never) } as never,
		{ register: async () => ({}) as never, voidBySource: async () => {} } as never,
		{
			publish: async (topic: string, _aggregate: unknown, data: { change: string }) => {
				events.push(`${topic}:${data.change}`);
				return null;
			},
		} as never,
	);
});

const body = (lines: { deliveryNoteItemId: string; quantity: string; serialNumbers?: string[] }[]) =>
	salesReturnBodySchema.parse({ deliveryNoteId: NOTE, reason: 'Rusak', lines });

async function approved(lines: Parameters<typeof body>[0]) {
	const created = await service.create(CREATOR, body(lines));
	await service.submit(CREATOR, created.id);
	return service.decide(APPROVER, created.id, { decision: 'approve' });
}

const actor = { userId: 'user-warehouse', organizationId: 'org-1' };

describe('creating a sales return', () => {
	test('copies price, delivery cost and warehouse; total at the order price', async () => {
		const created = await service.create(CREATOR, body([{ deliveryNoteItemId: CABLE_LINE, quantity: '2' }]));
		expect(created.warehouseId).toBe(WAREHOUSE);
		expect(created.totalAmount).toBe(15_000_00);
		const [item] = await returns.findItems(created.id);
		expect(item?.unitCost).toBe(5_000_00);
		expect(item?.orderItemId).toBe(`${CABLE_LINE}-so`);
	});

	test('only from a shipped or delivered note', async () => {
		noteStatus = 'prepared';
		await expect(service.create(CREATOR, body([{ deliveryNoteItemId: CABLE_LINE, quantity: '1' }]))).rejects.toBeInstanceOf(
			SalesReturnDeliveryError,
		);
	});

	test('refuses non-stock lines, over-quantity counting live returns, and wrong serials', async () => {
		await expect(service.create(CREATOR, body([{ deliveryNoteItemId: SERVICE_LINE, quantity: '1' }]))).rejects.toMatchObject({
			key: 'sales.returnLine.notStock',
		});
		await service.create(CREATOR, body([{ deliveryNoteItemId: CABLE_LINE, quantity: '9' }]));
		await expect(service.create(CREATOR, body([{ deliveryNoteItemId: CABLE_LINE, quantity: '2' }]))).rejects.toMatchObject({
			key: 'sales.returnLine.over',
		});
		await expect(
			service.create(CREATOR, body([{ deliveryNoteItemId: READER_LINE, quantity: '1', serialNumbers: ['SN-9'] }])),
		).rejects.toMatchObject({ key: 'sales.returnLine.serials' });
		await service.create(CREATOR, body([{ deliveryNoteItemId: READER_LINE, quantity: '1', serialNumbers: ['SN-1'] }]));
		await expect(
			service.create(CREATOR, body([{ deliveryNoteItemId: READER_LINE, quantity: '1', serialNumbers: ['SN-1'] }])),
		).rejects.toMatchObject({ key: 'sales.returnLine.serials' });
	});
});

describe('approving and receiving', () => {
	test('never approved by its creator; numbered RTJ', async () => {
		const created = await service.create(CREATOR, body([{ deliveryNoteItemId: CABLE_LINE, quantity: '1' }]));
		await service.submit(CREATOR, created.id);
		await expect(service.decide(CREATOR, created.id, { decision: 'approve' })).rejects.toBeInstanceOf(SalesReturnSelfApprovalError);
		const ok = await service.decide(APPROVER, created.id, { decision: 'approve' });
		expect(ok.code).toBe('0001/RTJ/IMS/XI/26');
	});

	test('receiving books return_in at the delivery cost, units per condition, releases the order', async () => {
		const row = await approved([
			{ deliveryNoteItemId: CABLE_LINE, quantity: '3' },
			{ deliveryNoteItemId: READER_LINE, quantity: '2', serialNumbers: ['SN-1', 'SN-2'] },
		]);
		const [cable, reader] = await returns.findItems(row.id);
		const done = await service.receive(actor, row.id, {
			lines: [
				{ salesReturnItemId: cable!.id, condition: 'good' },
				{ salesReturnItemId: reader!.id, condition: 'damaged', binId: BIN_DAMAGED },
			],
		});
		expect(done.status).toBe('received');
		expect(movements).toEqual([
			{ movementType: 'return_in', quantity: '3', unitCost: 5_000_00, binId: null, condition: 'good' },
			{ movementType: 'return_in', quantity: '2', unitCost: 1_200_000_00, binId: BIN_DAMAGED, condition: 'damaged' },
		]);
		expect(units).toEqual([
			{ serial: 'SN-1', status: 'damaged' },
			{ serial: 'SN-2', status: 'damaged' },
		]);
		expect(released).toEqual([
			{ orderItemId: `${CABLE_LINE}-so`, quantity: '3' },
			{ orderItemId: `${READER_LINE}-so`, quantity: '2' },
		]);
		expect(reopened).toBe(1);
		expect((await returns.findItems(row.id)).map((item) => item.condition)).toEqual(['good', 'damaged']);
		expect(events).toEqual(['sales_return.updated:submitted', 'sales_return.updated:approved', 'sales_return.updated:received']);
	});

	test('B-13: a damaged line without serials comes in as damaged stock, a good one as sellable', async () => {
		const damaged = await approved([{ deliveryNoteItemId: CABLE_LINE, quantity: '2' }]);
		const [line] = await returns.findItems(damaged.id);
		await service.receive(actor, damaged.id, { lines: [{ salesReturnItemId: line!.id, condition: 'damaged' }] });
		const good = await approved([{ deliveryNoteItemId: CABLE_LINE, quantity: '1' }]);
		const [goodLine] = await returns.findItems(good.id);
		await service.receive(actor, good.id, { lines: [{ salesReturnItemId: goodLine!.id, condition: 'good' }] });
		expect(movements).toEqual([
			{ movementType: 'return_in', quantity: '2', unitCost: 5_000_00, binId: null, condition: 'damaged' },
			{ movementType: 'return_in', quantity: '1', unitCost: 5_000_00, binId: null, condition: 'good' },
		]);
	});

	test('every line needs a condition, and storages must be the warehouse’s', async () => {
		const row = await approved([
			{ deliveryNoteItemId: CABLE_LINE, quantity: '1' },
			{ deliveryNoteItemId: READER_LINE, quantity: '1', serialNumbers: ['SN-1'] },
		]);
		const [cable] = await returns.findItems(row.id);
		await expect(service.receive(actor, row.id, { lines: [{ salesReturnItemId: cable!.id, condition: 'good' }] })).rejects.toMatchObject({
			key: 'sales.returnReceive.lines',
		});
		const [, reader] = await returns.findItems(row.id);
		await expect(
			service.receive(actor, row.id, {
				lines: [
					{ salesReturnItemId: cable!.id, condition: 'good', binId: '0190a1b2-0000-7000-8000-0000000000aa' },
					{ salesReturnItemId: reader!.id, condition: 'good' },
				],
			}),
		).rejects.toMatchObject({ key: 'sales.returnReceive.bin' });
	});

	test('a serial no longer sold fails the whole receipt; only approved returns are received', async () => {
		const row = await approved([{ deliveryNoteItemId: READER_LINE, quantity: '1', serialNumbers: ['SN-2'] }]);
		const [reader] = await returns.findItems(row.id);
		sold = ['SN-1'];
		await expect(
			service.receive(actor, row.id, { lines: [{ salesReturnItemId: reader!.id, condition: 'good' }] }),
		).rejects.toMatchObject({ key: 'sales.returnLine.notSold' });
		const draft = await service.create(CREATOR, body([{ deliveryNoteItemId: CABLE_LINE, quantity: '1' }]));
		const [line] = await returns.findItems(draft.id);
		await expect(
			service.receive(actor, draft.id, { lines: [{ salesReturnItemId: line!.id, condition: 'good' }] }),
		).rejects.toBeInstanceOf(SalesReturnStateError);
	});

	test('a return without a warehouse cannot be received (ADR-0014: the link is nullable)', async () => {
		const row = await approved([{ deliveryNoteItemId: CABLE_LINE, quantity: '1' }]);
		returns.rows.find((r) => r.id === row.id)!.warehouseId = null;
		await expect(
			service.receive(actor, row.id, { lines: [{ salesReturnItemId: `${row.id}-0`, condition: 'good' }] }),
		).rejects.toMatchObject({ key: 'sales.returnWarehouseRequired' });
		expect(movements).toEqual([]);
	});

	test('a received return cannot be cancelled', async () => {
		const row = await approved([{ deliveryNoteItemId: CABLE_LINE, quantity: '1' }]);
		const [cable] = await returns.findItems(row.id);
		await service.receive(actor, row.id, { lines: [{ salesReturnItemId: cable!.id, condition: 'good' }] });
		await expect(service.cancel(CREATOR, row.id, 'late')).rejects.toMatchObject({ key: 'sales.returnState.notCancellable' });
	});
});

/** P7-3: hands a hand-built service the audit writer and runner the container injects. */
function arm<T extends object>(service: T, withRunner = false): AuditWriterDouble {
	const audit = new AuditWriterDouble();
	Object.assign(service, { audit }, withRunner ? { transactions: { run: async (work: (tx: unknown) => Promise<unknown>) => work('tx') } } : {});
	return audit;
}

describe('K1 maker-checker on sales returns (P7-3)', () => {
	test('the owner approves their own return, audited; a non-owner is refused', async () => {
		const audit = arm(service);
		const own = await service.create(CREATOR, body([{ deliveryNoteItemId: CABLE_LINE, quantity: '1' }]));
		await service.submit(CREATOR, own.id);
		await expect(service.decide(CREATOR, own.id, { decision: 'approve' }, ['sales'])).rejects.toBeInstanceOf(SalesReturnSelfApprovalError);
		const approved = await service.decide(CREATOR, own.id, { decision: 'approve' }, ['owner']);
		expect(approved.status).toBe('approved');
		expect(audit.txEntries.map(({ entry }) => [entry.action, entry.meta?.self_approved])).toEqual([['sales_return.approved', true]]);
	});
});
