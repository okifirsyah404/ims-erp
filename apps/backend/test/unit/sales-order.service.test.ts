/**
 * Sales orders (ADR-0011 step 3d): created only from an approved or sent
 * SPH, which becomes Deal in the same step; one live order per SPH;
 * cancelling reopens the SPH; visibility follows the SPH owner. BE-3-6
 * (ERP-0328): every order creates its project in the same transaction, or
 * joins the project its SPH names; cancelling releases it.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type {
	QuotationStatus,
	TQuotationItemSelect,
	TQuotationSectionSelect,
	TQuotationSelect,
	TOrderItemSelect,
	TOrderSelect,
} from '@drizzle/schemas/sale.schema';
import { cancelSalesOrderSchema, createSalesOrderSchema } from '../../src/app/sale/contracts/sales-order.contract';
import type {
	ISalesOrderRepository,
	TSalesOrderHeaderData,
	TSalesOrderItemData,
} from '../../src/app/sale/contracts/sales-order.repository.interface';
import { QuotationNotFoundError } from '../../src/app/sale/errors/quotation.errors';
import {
	SalesOrderBilledError,
	SalesOrderExistsError,
	SalesOrderHasProjectWorkError,
	SalesOrderNotCancellableError,
	SalesOrderNotFoundError,
	SalesOrderQuotationNotReadyError,
} from '../../src/app/sale/errors/sales-order.errors';
import { ProjectNotJoinableError } from '../../src/app/project/errors/project.errors';
import type { TOrderForProject, TOrderRelease } from '../../src/app/project/services/exported-project.service';
import { SalesOrderDeliveredError } from '../../src/app/sale/errors/delivery-note.errors';
import { SalesOrderService, type TSalesOrderContext } from '../../src/app/sale/services/sales-order.service';

const Q = '0190a1b2-0000-7000-8000-0000000000f1';

let quotations: Map<string, TQuotationSelect>;

class FakeOrders implements ISalesOrderRepository {
	rows: TOrderSelect[] = [];
	items = new Map<string, TOrderItemSelect[]>();
	history: { id: string; to: string }[] = [];

	async paginate(request: Parameters<ISalesOrderRepository['paginate']>[0]) {
		const data = this.rows.filter((row) => !request.salesPersonUserId || row.salesPersonUserId === request.salesPersonUserId);
		return { meta: { page: 1, limit: 20, total: data.length, totalPages: 1 }, data };
	}
	async findById(id: string) {
		return this.rows.find((row) => row.id === id) ?? null;
	}
	async findItems(id: string) {
		return this.items.get(id) ?? [];
	}
	async findHistory() {
		return [];
	}
	async findLiveByQuotation(quotationId: string) {
		return this.rows.find((row) => row.quotationId === quotationId && row.status !== 'cancelled') ?? null;
	}
	async createFromQuotation(header: TSalesOrderHeaderData, items: TSalesOrderItemData[], actor: string) {
		const quotation = quotations.get(header.quotationId);
		if (!quotation || !(['approved', 'sent'] as QuotationStatus[]).includes(quotation.status)) return null;
		if (await this.findLiveByQuotation(header.quotationId)) throw Object.assign(new Error('dup'), { code: '23505' });
		quotation.status = 'won';
		quotation.closedBy = actor;
		const order = { ...header, id: crypto.randomUUID(), status: 'confirmed' } as TOrderSelect;
		this.rows.push(order);
		this.items.set(order.id, items as TOrderItemSelect[]);
		this.history.push({ id: order.id, to: 'confirmed' });
		return order;
	}
	async setProject(orderId: string, projectId: string) {
		const order = await this.findById(orderId);
		return order ? Object.assign(order, { projectId }) : null;
	}
	async findByProject(projectId: string) {
		return this.rows.filter((row) => row.projectId === projectId && row.status !== 'cancelled');
	}
	async cancel(id: string, actor: string, reason: string) {
		const order = await this.findById(id);
		if (!order || order.status !== 'confirmed') return null;
		Object.assign(order, { status: 'cancelled', cancelledBy: actor, cancellationReason: reason });
		const quotation = quotations.get(order.quotationId)!;
		quotation.status = quotation.sentAt ? 'sent' : 'approved';
		quotation.closedBy = null;
		return order;
	}
	async allocateDelivery() {
		return { ok: true as const };
	}
	async markInProgress() {}
	async reopenForReplacement() {}
}

function quotation(status: QuotationStatus, overrides: Partial<TQuotationSelect> = {}): TQuotationSelect {
	return {
		id: Q,
		code: '1376/QT/IMS/X/26-R1',
		baseCode: '1376/QT/IMS/X/26',
		status,
		title: 'Penawaran swing gate',
		customerId: '0190a1b2-0000-7000-8000-0000000000c1',
		customerSnapshot: { code: 'PT-MAJU', name: 'PT Maju' },
		attention: 'Ibu Gloris',
		paymentTerms: 'DP 50% - 50% BAST',
		paymentSchedule: [
			{ label: 'DP', percentBps: 5000 },
			{ label: 'BAST', percentBps: 5000 },
		],
		guarantee: '1 Year',
		vatEnabled: true,
		vatRateBps: 1100,
		subtotal: 1_000_000_00,
		discountTotal: 0,
		taxTotal: 110_000_00,
		grandTotal: 1_110_000_00,
		currencyCode: 'IDR',
		createdBy: 'sales-1',
		sentAt: null,
		projectKind: 'with_installation',
		projectId: null,
		leadId: null,
		companyId: null,
		...overrides,
	} as TQuotationSelect;
}

const sales: TSalesOrderContext = { actorUserId: 'sales-1', canViewAll: false, canUseAnyQuotation: false };
const sales2: TSalesOrderContext = { actorUserId: 'sales-2', canViewAll: false, canUseAnyQuotation: false };
const manager: TSalesOrderContext = { actorUserId: 'manager', canViewAll: true, canUseAnyQuotation: true };
const finance: TSalesOrderContext = { actorUserId: 'finance', canViewAll: true, canUseAnyQuotation: false };

let orders: FakeOrders;
let billed: Set<string>;
let delivering: Set<string>;
/** The project contract double: projects by id; `working` = projects with work recorded. */
type TFakeProject = { id: string; code: string; stage: string; kind: TOrderForProject['projectKind']; orderId: string; customerId: string | null; status: string; contractValue: number };
let projects: TFakeProject[];
let working: Set<string>;
/** Transactions the service opened, and the handle each project call received. */
let projectTx: unknown[];
let failRegistry: boolean;
const TX = { tx: true };
/** Registry calls made by the service (ERP-0044). */
let published: { topic: string; data: Record<string, unknown> }[] = [];
let registered: { code: string; sourceId: string }[];
let voided: string[];
let service: SalesOrderService;
const create = (ctx: TSalesOrderContext, extra: Record<string, unknown> = {}) =>
	service.create(ctx, createSalesOrderSchema.parse({ quotationId: Q, ...extra }));

beforeEach(() => {
	quotations = new Map();
	billed = new Set();
	delivering = new Set();
	projects = [];
	working = new Set();
	projectTx = [];
	failRegistry = false;
	orders = new FakeOrders();
	registered = [];
	voided = [];
	published = [];
	service = new SalesOrderService(
		orders,
		{
			findById: async (id: string) => quotations.get(id) ?? null,
			findItems: async () =>
				[
					{ id: 'qi-1', sectionId: 'qs-1', itemId: 'it-1', sku: 'SG-01', name: 'Swing gate', specification: null, note: 'optional', unit: 'set', quantity: '2', unitPrice: 50_000_000, discountAmount: 0, lineTotal: 100_000_000 },
				] as TQuotationItemSelect[],
			// DB-11-1: the order line keeps the title of its SPH section.
			findSections: async () =>
				[{ id: 'qs-1', quotationId: Q, title: 'POS MASUK', sortOrder: 0 }] as TQuotationSectionSelect[],
		},
		{ next: async () => '0001/SO/IMS/XI/26' },
		{ getUser: async (id: string) => ({ id, name: `User ${id}` }) as never },
		{ hasLiveInvoices: async (id: string) => billed.has(id) },
		{ hasLiveNotes: async (id: string) => delivering.has(id) },
		{
			async createForOrder(order: TOrderForProject, _actor: unknown, tx?: unknown) {
				projectTx.push(tx);
				const project: TFakeProject = {
					id: crypto.randomUUID(),
					code: `PRJ-${projects.length + 1}`,
					stage: 'preparation',
					kind: order.projectKind,
					orderId: order.id,
					customerId: order.customerId,
					status: 'active',
					contractValue: order.grandTotal,
				};
				projects.push(project);
				return project as never;
			},
			async attachOrder(projectId: string, order: { grandTotal: number }, tx?: unknown) {
				projectTx.push(tx);
				const project = projects.find((row) => row.id === projectId && row.status !== 'cancelled');
				if (!project) throw new ProjectNotJoinableError();
				project.contractValue += order.grandTotal;
				return project as never;
			},
			async releaseOrder(order, options, _reason, tx?: unknown): Promise<TOrderRelease> {
				projectTx.push(tx);
				const project = projects.find((row) => row.id === order.projectId);
				if (!project || project.status === 'cancelled') return { outcome: 'none' };
				if (project.orderId !== order.id) {
					project.contractValue -= order.grandTotal;
					return { outcome: 'lowered', projectId: project.id };
				}
				if (options.hasOtherOrders || working.has(project.id) || project.stage !== 'preparation') return { outcome: 'blocked', projectId: project.id };
				project.status = 'cancelled';
				return { outcome: 'cancelled', projectId: project.id };
			},
			async badge(id: string | null | undefined) {
				const project = projects.find((row) => row.id === id);
				return project ? { id: project.id, code: project.code, stage: project.stage, kind: project.kind } : null;
			},
		},
		{
			register: async (input) => {
				if (failRegistry) throw new Error('registry down');
				registered.push(input);
				return {} as never;
			},
			voidBySource: async (module, sourceType, sourceId) => {
				voided.push(`${module}/${sourceType}/${sourceId}`);
				return 1;
			},
		},
		{
			// One transaction: a failure rolls the fake stores back, like Postgres.
			async run<T>(work: (tx: never) => Promise<T>): Promise<T> {
				const before = { projects: projects.map((row) => ({ ...row })), orders: orders.rows.map((row) => ({ ...row })), status: [...quotations.values()].map((row) => row.status) };
				try {
					return await work(TX as never);
				} catch (error) {
					projects = before.projects;
					orders.rows = before.orders;
					[...quotations.values()].forEach((row, index) => {
						row.status = before.status[index]!;
					});
					throw error;
				}
			},
		},
		{
			publish: async (topic: string, _aggregate: unknown, data: Record<string, unknown>) => {
				published.push({ topic, data });
				return null;
			},
		},
	);
});

describe('creating an order from an SPH', () => {
	test('copies customer, terms, lines and amounts; the SPH becomes Deal', async () => {
		quotations.set(Q, quotation('approved'));
		const order = await create(sales, { customerPoNumber: 'PO-77', orderDate: '2026-11-06' });
		expect(order).toMatchObject({
			code: '0001/SO/IMS/XI/26',
			status: 'confirmed',
			quotationCode: '1376/QT/IMS/X/26-R1',
			customerPoNumber: 'PO-77',
			orderDate: '2026-11-06',
			grandTotal: 1_110_000_00,
			taxTotal: 110_000_00,
			salesPersonUserId: 'sales-1',
			paymentTerms: 'DP 50% - 50% BAST',
		});
		expect(order.paymentSchedule).toHaveLength(2);
		// DB-11-1 (ERP-0329): each line carries its SPH section title and note.
		expect(await orders.findItems(order.id)).toMatchObject([
			{ quotationItemId: 'qi-1', sku: 'SG-01', quantity: '2', sectionTitle: 'POS MASUK', note: 'optional' },
		]);
		expect(quotations.get(Q)!.status).toBe('won');
		// ADR-0034 Q33: the Deal is published after the commit.
		expect(published).toEqual([
			{ topic: 'quotation.won', data: expect.objectContaining({ status: 'won', salesOrder: { id: order.id, code: '0001/SO/IMS/XI/26' } }) },
		]);
		// ERP-0044: the registry row shares the business code and source id.
		expect(registered).toEqual([
			expect.objectContaining({
				code: '0001/SO/IMS/XI/26',
				documentType: 'order',
				module: 'sale',
				sourceType: 'sales_order',
				sourceId: order.id,
				issuedOn: '2026-11-06',
			}),
		]);
		expect(voided).toEqual([]);
	});

	test('a sent SPH works too; draft, submitted, rejected and lost do not', async () => {
		quotations.set(Q, quotation('sent'));
		await create(sales);
		for (const status of ['draft', 'submitted', 'rejected', 'lost', 'superseded'] as const) {
			quotations.set(Q, quotation(status));
			await expect(create(sales)).rejects.toBeInstanceOf(SalesOrderQuotationNotReadyError);
		}
	});

	test('one live order per SPH', async () => {
		quotations.set(Q, quotation('approved'));
		await create(sales);
		await expect(create(sales)).rejects.toBeInstanceOf(SalesOrderExistsError);
	});

	test("a salesperson cannot use another's SPH; a manager can", async () => {
		quotations.set(Q, quotation('approved'));
		await expect(create(sales2)).rejects.toBeInstanceOf(QuotationNotFoundError);
		const order = await create(manager);
		expect(order.salesPersonUserId).toBe('sales-1');
		expect(order.createdBy).toBe('manager');
	});
});

describe('BE-3-6 the project of an order', () => {
	test('creating an order creates exactly one project with the SPH kind, in the order transaction', async () => {
		quotations.set(Q, quotation('approved', { projectKind: 'without_installation' }));
		const order = await create(sales);
		expect(projects).toHaveLength(1);
		expect(projects[0]).toMatchObject({ orderId: order.id, kind: 'without_installation', contractValue: 1_110_000_00 });
		expect(order).toMatchObject({ projectId: projects[0]!.id, projectKind: 'without_installation', projectCreated: true });
		expect(order.project).toEqual({ id: projects[0]!.id, code: 'PRJ-1', stage: 'preparation', kind: 'without_installation' });
		expect(projectTx).toEqual([TX]);
		// A second order for the same SPH is refused and makes no second project.
		await expect(create(sales)).rejects.toBeInstanceOf(SalesOrderExistsError);
		expect(projects).toHaveLength(1);
		// The detail carries the badge.
		expect((await service.get(manager, order.id)).project).toMatchObject({ id: projects[0]!.id, code: 'PRJ-1' });
	});

	test('a failed order leaves no project; the retry makes exactly one', async () => {
		quotations.set(Q, quotation('approved'));
		failRegistry = true;
		await expect(create(sales)).rejects.toThrow('registry down');
		expect(projects).toHaveLength(0);
		expect(orders.rows).toHaveLength(0);
		failRegistry = false;
		await create(sales);
		expect(projects).toHaveLength(1);
	});

	test('an SPH that names a project: the order joins it and creates none', async () => {
		quotations.set(Q, quotation('approved'));
		const first = await create(sales);
		const R = '0190a1b2-0000-7000-8000-0000000000f2';
		quotations.set(R, quotation('approved', { id: R, code: 'SPH-R', projectId: first.projectId, grandTotal: 50_000_00 }));
		const renewal = await service.create(sales, createSalesOrderSchema.parse({ quotationId: R }));
		expect(projects).toHaveLength(1);
		expect(renewal).toMatchObject({ projectId: first.projectId, projectCreated: false });
		expect(projects[0]!.contractValue).toBe(1_160_000_00);
	});

	test('a cancelled named project refuses the order and rolls it back', async () => {
		quotations.set(Q, quotation('approved'));
		const first = await create(sales);
		projects[0]!.status = 'cancelled';
		const R = '0190a1b2-0000-7000-8000-0000000000f2';
		quotations.set(R, quotation('approved', { id: R, code: 'SPH-R', projectId: first.projectId }));
		await expect(service.create(sales, createSalesOrderSchema.parse({ quotationId: R }))).rejects.toBeInstanceOf(ProjectNotJoinableError);
		expect(quotations.get(R)!.status).toBe('approved');
		expect(orders.rows).toHaveLength(1);
	});
});

describe('visibility', () => {
	test('salespeople see the orders of their own SPHs; managers and billing staff see all', async () => {
		quotations.set(Q, quotation('approved'));
		const order = await create(sales);
		expect((await service.list(sales2, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data).toHaveLength(0);
		await expect(service.get(sales2, order.id)).rejects.toBeInstanceOf(SalesOrderNotFoundError);
		expect((await service.get(finance, order.id)).salesPerson?.name).toBe('User sales-1');
		expect((await service.list(manager, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data).toHaveLength(1);
	});
});

describe('cancelling', () => {
	test('needs a reason; reopens the SPH to sent (or approved); twice is refused', async () => {
		expect(() => cancelSalesOrderSchema.parse({ reason: ' ' })).toThrow();
		quotations.set(Q, quotation('sent', { sentAt: new Date() }));
		const order = await create(sales);
		const cancelled = await service.cancel(manager, order.id, 'Customer batal');
		expect(cancelled).toMatchObject({ status: 'cancelled', cancellationReason: 'Customer batal' });
		expect(quotations.get(Q)!.status).toBe('sent');
		// ERP-0044: a cancelled order is voided in the registry.
		expect(voided).toEqual([`sale/order/${order.id}`]);
		await expect(service.cancel(manager, order.id, 'lagi')).rejects.toBeInstanceOf(SalesOrderNotCancellableError);
		// The reopened SPH can become an order again.
		expect((await create(sales)).status).toBe('confirmed');
	});

	test('an SPH approved but never sent goes back to approved', async () => {
		quotations.set(Q, quotation('approved'));
		const order = await create(sales);
		await service.cancel(manager, order.id, 'Salah pelanggan');
		expect(quotations.get(Q)!.status).toBe('approved');
	});

	test('an order with live invoices cannot be cancelled', async () => {
		quotations.set(Q, quotation('approved'));
		const order = await create(sales);
		billed.add(order.id);
		await expect(service.cancel(manager, order.id, 'batal')).rejects.toBeInstanceOf(SalesOrderBilledError);
		expect(quotations.get(Q)!.status).toBe('won');
	});

	test('BE-3-6: the creating order cancels its empty project in the same transaction', async () => {
		quotations.set(Q, quotation('approved'));
		const order = await create(sales);
		await service.cancel(manager, order.id, 'batal');
		expect(projects[0]!.status).toBe('cancelled');
		expect(projectTx[projectTx.length - 1]).toBe(TX);
	});

	test('BE-3-6: a project with work refuses the creating order cancel, and nothing changes', async () => {
		quotations.set(Q, quotation('approved'));
		const order = await create(sales);
		working.add(order.projectId!);
		await expect(service.cancel(manager, order.id, 'batal')).rejects.toBeInstanceOf(SalesOrderHasProjectWorkError);
		expect((await orders.findById(order.id))!.status).toBe('confirmed');
		expect(quotations.get(Q)!.status).toBe('won');
		expect(projects[0]!.status).toBe('active');
	});

	test('BE-3-6: the creating order cannot leave while a renewal joined its project; the renewal only lowers the value', async () => {
		quotations.set(Q, quotation('approved'));
		const first = await create(sales);
		const R = '0190a1b2-0000-7000-8000-0000000000f2';
		quotations.set(R, quotation('approved', { id: R, code: 'SPH-R', projectId: first.projectId, grandTotal: 50_000_00 }));
		const renewal = await service.create(sales, createSalesOrderSchema.parse({ quotationId: R }));
		expect(projects[0]!.contractValue).toBe(1_110_000_00 + 50_000_00);
		await expect(service.cancel(manager, first.id, 'batal')).rejects.toBeInstanceOf(SalesOrderHasProjectWorkError);
		await service.cancel(manager, renewal.id, 'batal');
		expect(projects[0]).toMatchObject({ status: 'active', contractValue: 1_110_000_00 });
		// Now alone again: the creating order may go, with its empty project.
		await service.cancel(manager, first.id, 'batal');
		expect(projects[0]!.status).toBe('cancelled');
	});

	test('an order with live delivery notes cannot be cancelled', async () => {
		quotations.set(Q, quotation('approved'));
		const order = await create(sales);
		delivering.add(order.id);
		await expect(service.cancel(manager, order.id, 'batal')).rejects.toBeInstanceOf(SalesOrderDeliveredError);
		expect(quotations.get(Q)!.status).toBe('won');
	});
});
