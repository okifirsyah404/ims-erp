/**
 * Service tickets (M07, ADR-0011 step 6c): opened for an active customer with
 * the warranty check stored, references validated, assignment to members
 * who can work tickets, the assignee-only rule, the state machine, and the
 * customer's confirmation to close.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TTicketSelect } from '@drizzle/schemas/ticket.schema';
import { createTicketSchema, ticketListQuerySchema } from '../../src/app/ticket/contracts/ticket.contract';
import {
	TicketAssigneeError,
	TicketNotBillableError,
	TicketNotFoundError,
	TicketReferenceError,
	TicketUnitFilterError,
	TicketStateError,
} from '../../src/app/ticket/errors/ticket.errors';
import { TicketService, type TTicketContext } from '../../src/app/ticket/services/ticket.service';
import { ExportedTicketService } from '../../src/app/ticket/services/exported-ticket.service';

const CUSTOMER = '0190a1b2-0000-7000-8000-00000000c001';
const OTHER = '0190a1b2-0000-7000-8000-00000000c002';
const PROJECT = '0190a1b2-0000-7000-8000-00000000c0a1';

const cs: TTicketContext = { organizationId: 'org', actorUserId: 'cs', canManage: true };
const tech: TTicketContext = { organizationId: 'org', actorUserId: 'tech', canManage: false };

let tickets: TTicketSelect[];
/** Registry calls made by the service (ERP-0044). */
let registered: { code: string; sourceId: string; documentType: string }[];
let service: TicketService;
let published: Record<string, unknown>[];

beforeEach(() => {
	tickets = [];
	published = [];
	registered = [];
	const roles: Record<string, string> = { cs: 'customer_service', tech: 'technician', sales: 'sales' };
	service = new TicketService(
		{
			paginate: async (query) => {
				const data = tickets.filter(
					(row) =>
						(!query.assigneeUserId || row.assigneeUserId === query.assigneeUserId) &&
						(!query.customerId || row.customerId === query.customerId) &&
						(!query.projectId || row.projectId === query.projectId) &&
						(!query.productUnitId || row.productUnitId === query.productUnitId) &&
						(!query.componentUnitId || row.componentUnitId === query.componentUnitId),
				);
				return { meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: data.length, totalPages: 1 }, data };
			},
			findById: async (id) => tickets.find((row) => row.id === id) ?? null,
			listByCustomer: async (customerId) => tickets.filter((row) => row.customerId === customerId),
			hasProjectTickets: async (projectId: string) => tickets.some((row) => row.projectId === projectId),
			async create(data) {
				const row = { ...data, id: crypto.randomUUID(), status: 'new', assigneeUserId: null } as TTicketSelect;
				tickets.push(row);
				return row;
			},
			async transition(id, from, data) {
				const row = tickets.find((ticket) => ticket.id === id);
				return row && from.includes(row.status) ? Object.assign(row, data) : null;
			},
		},
		{
			check: async (query) =>
				query.serialNumber === 'SG-1'
					? { customerId: CUSTOMER, projectId: PROJECT, projectCode: 'PRJ-1', deviceDescription: 'Swing Gate', inWarranty: true, warrantyEndsOn: '2026-12-23', warrantyCode: 'SG-GARANSI-1' }
					: { customerId: null, projectId: null, projectCode: null, deviceDescription: null, inWarranty: false, warrantyEndsOn: null, warrantyCode: null },
		},
		{ getActiveCustomer: async (id: string) => (id === CUSTOMER || id === OTHER ? ({ id, name: `Customer ${id.slice(-4)}` } as never) : null) },
		{ getProject: async (id: string) => (id === PROJECT ? ({ id, customerId: CUSTOMER } as never) : null) },
		{
			getMemberRole: async (_org, userId) => roles[userId] ?? null,
			listMembers: async () => ({ meta: { page: 1, limit: 100, total: 3, totalPages: 1 }, data: Object.entries(roles).map(([userId, role]) => ({ userId, role, user: { name: userId } })) }) as never,
		},
		{ hasPermission: async (_org, names) => names.includes('customer_service') || names.includes('technician') },
		{ getUser: async (id: string) => ({ id, name: `User ${id}` }) as never },
		{ next: async () => '0001/TKT/IMS/XI/26' },
		{
			publish: async (_topic, _aggregate, data) => {
				published.push(data);
				return null;
			},
		},
		{
			// ERP-0044: registry side effect is asserted through `registered`.
			register: async (input) => {
				registered.push(input);
				return {} as never;
			},
		},
		// ERP-0022 message thread: not exercised here (see customer-portal.test.ts).
		{ list: async () => [], latestCustomerVisible: async () => new Map(), create: async () => ({}) as never },
		undefined,
		// BE-11-1: `SHARED-1` is both a product unit and a component unit serial.
		{
			resolveProductUnitBySerial: async (serial: string) =>
				serial === 'SG-1' || serial === 'SHARED-1' ? { id: PRODUCT_UNIT, productModelId: 'gate', warrantyExpiresOn: null } : null,
		},
		{
			resolveComponentUnitBySerial: async (serial: string) =>
				serial === 'PSU-1' || serial === 'SHARED-1' ? { id: COMPONENT_UNIT, componentModelId: 'psu', warrantyExpiresOn: null } : null,
		},
	);
});

const PRODUCT_UNIT = '0190a1b2-0000-7000-8000-0000000000e1';
const COMPONENT_UNIT = '0190a1b2-0000-7000-8000-0000000000e2';
const page = { page: 1, limit: 20, sort: 'createdAt', order: 'desc' } as const;

describe('service history per unit (BE-11-1)', () => {
	test('the typed serial resolves to a product unit, else a component unit, else none', async () => {
		expect(await open({ serialNumber: 'SG-1' })).toMatchObject({ productUnitId: PRODUCT_UNIT, componentUnitId: null });
		expect(await open({ serialNumber: 'PSU-1' })).toMatchObject({ productUnitId: null, componentUnitId: COMPONENT_UNIT });
		expect(await open({ serialNumber: 'SHARED-1' })).toMatchObject({ productUnitId: PRODUCT_UNIT, componentUnitId: null });
		expect(await open({ serialNumber: 'UNKNOWN' })).toMatchObject({ productUnitId: null, componentUnitId: null, serialNumber: 'UNKNOWN' });
		expect(await open()).toMatchObject({ productUnitId: null, componentUnitId: null });
	});

	test('the list filters by either unit id, not both', async () => {
		const gate = await open({ serialNumber: 'SG-1' });
		const psu = await open({ serialNumber: 'PSU-1' });
		await open();
		expect((await service.list(cs, { ...page, productUnitId: PRODUCT_UNIT })).data.map((row) => row.id)).toEqual([gate.id]);
		expect((await service.list(cs, { ...page, componentUnitId: COMPONENT_UNIT })).data.map((row) => row.id)).toEqual([psu.id]);
		await expect(service.list(cs, { ...page, productUnitId: PRODUCT_UNIT, componentUnitId: COMPONENT_UNIT })).rejects.toBeInstanceOf(
			TicketUnitFilterError,
		);
	});
});

const open = (extra: Record<string, unknown> = {}) =>
	service.create(cs, createTicketSchema.parse({ customerId: CUSTOMER, channel: 'whatsapp', reporterName: 'Pak Aris', complaint: 'Gate tidak membuka', ...extra }));

describe('service tickets', () => {
	test('B-40: the list filters by customer; a technician still sees only assigned tickets', async () => {
		const ticket = await open();
		expect((await service.list(cs, { page: 1, limit: 20, sort: 'createdAt', order: 'desc', customerId: CUSTOMER })).data.map((row) => row.id)).toEqual([ticket.id]);
		expect((await service.list(cs, { page: 1, limit: 20, sort: 'createdAt', order: 'desc', customerId: OTHER })).data).toEqual([]);
		expect((await service.list(tech, { page: 1, limit: 20, sort: 'createdAt', order: 'desc', customerId: CUSTOMER })).data).toEqual([]);
		await service.assign(cs, ticket.id, 'tech');
		expect((await service.list(tech, { page: 1, limit: 20, sort: 'createdAt', order: 'desc', customerId: CUSTOMER })).data).toHaveLength(1);
	});


	test('opened with the warranty check stored; device and project from the serial', async () => {
		const ticket = await open({ serialNumber: 'SG-1' });
		expect(ticket).toMatchObject({
			code: '0001/TKT/IMS/XI/26',
			status: 'new',
			inWarranty: true,
			warrantyEndsOn: '2026-12-23',
			projectId: PROJECT,
			deviceDescription: 'Swing Gate',
		});
		expect((await open({ serialNumber: 'UNKNOWN' })).inWarranty).toBe(false);
	});

	test('references: active customer, project of that customer, serial of that customer', async () => {
		await expect(open({ customerId: '0190a1b2-0000-7000-8000-00000000c009' })).rejects.toMatchObject({ key: 'aftersales.ticketRef.customer' });
		await expect(open({ customerId: OTHER, projectId: PROJECT })).rejects.toMatchObject({ key: 'aftersales.ticketRef.project' });
		await expect(open({ customerId: OTHER, serialNumber: 'SG-1' })).rejects.toBeInstanceOf(TicketReferenceError);
	});

	test('assignment, assignee-only work, state machine and confirmed close', async () => {
		const ticket = await open();
		await expect(service.get(tech, ticket.id)).rejects.toBeInstanceOf(TicketNotFoundError);
		await expect(service.assign(cs, ticket.id, 'sales')).rejects.toBeInstanceOf(TicketAssigneeError);
		await service.assign(cs, ticket.id, 'tech');
		expect((await service.list(tech, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data).toHaveLength(1);
		await service.start(tech, ticket.id);
		await expect(service.start(tech, ticket.id)).rejects.toBeInstanceOf(TicketStateError);
		await expect(service.close(cs, ticket.id, { confirmedByName: 'Pak Aris', confirmationChannel: 'phone' })).rejects.toBeInstanceOf(TicketStateError);
		const resolved = await service.resolve(tech, ticket.id, { resolution: 'Ganti sensor', serviceCost: 15_000_000 });
		expect(resolved).toMatchObject({ status: 'resolved', resolvedBy: 'tech', serviceCost: 15_000_000 });
		await service.reopen(tech, ticket.id);
		await service.resolve(tech, ticket.id, { resolution: 'Ganti sensor + kabel', serviceCost: 20_000_000 });
		const closed = await service.close(cs, ticket.id, { confirmedByName: 'Pak Aris', confirmationChannel: 'phone' });
		expect(closed).toMatchObject({ status: 'closed', confirmedByName: 'Pak Aris', closedBy: 'cs' });
		// One service_ticket.updated event to n8n per successful change (M04).
		expect(published.map((event) => event.change)).toEqual(['created', 'assigned', 'started', 'resolved', 'reopened', 'resolved', 'closed']);
		expect(published[1]).toMatchObject({ code: '0001/TKT/IMS/XI/26', status: 'new', assignee: { userId: 'tech', name: 'User tech' }, customer: { id: CUSTOMER } });
		expect(published[published.length - 1]).toMatchObject({ status: 'closed', resolution: 'Ganti sensor + kabel', serviceCost: 20_000_000 });
		// ERP-0044: the closed ticket is registered once (opening and resolving are not).
		expect(registered).toEqual([
			expect.objectContaining({ code: '0001/TKT/IMS/XI/26', documentType: 'ticket', sourceId: ticket.id }),
		]);
	});

	test('a technician only sees tickets assigned to them; a manager works any ticket', async () => {
		const ticket = await open();
		await service.assign(cs, ticket.id, 'tech');
		const other: TTicketContext = { organizationId: 'org', actorUserId: 'tech-2', canManage: false };
		await expect(service.start(other, ticket.id)).rejects.toBeInstanceOf(TicketNotFoundError);
		expect((await service.list(other, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data).toHaveLength(0);
		expect((await service.start(cs, ticket.id)).status).toBe('in_progress');
	});
});

describe('billable ticket (B-31, KF-P1)', () => {
	const facade = () => new ExportedTicketService({ findById: async (id: string) => tickets.find((row) => row.id === id) ?? null });
	const row = (extra: Partial<TTicketSelect>) => {
		const ticket = {
			id: crypto.randomUUID(),
			code: '0009/TKT/IMS/XI/26',
			customerId: CUSTOMER,
			customerName: 'PT Maju',
			status: 'resolved',
			inWarranty: false,
			serviceCost: 35_000_000,
			deviceDescription: 'Door controller',
			serialNumber: 'XX-404',
			...extra,
		} as TTicketSelect;
		tickets.push(ticket);
		return ticket;
	};

	test('a resolved or closed paid ticket out of warranty is billable', async () => {
		const resolved = row({});
		expect(await facade().resolveBillableTicket(resolved.id)).toEqual({
			id: resolved.id,
			code: '0009/TKT/IMS/XI/26',
			customerId: CUSTOMER,
			customerName: 'PT Maju',
			serviceCost: 35_000_000,
			deviceDescription: 'Door controller',
			serialNumber: 'XX-404',
		});
		const closed = row({ status: 'closed' });
		expect((await facade().resolveBillableTicket(closed.id)).id).toBe(closed.id);
	});

	test('under warranty, not done, without cost or customer: not billable', async () => {
		await expect(facade().resolveBillableTicket(row({ inWarranty: true }).id)).rejects.toBeInstanceOf(TicketNotBillableError);
		await expect(facade().resolveBillableTicket(row({ status: 'in_progress' }).id)).rejects.toBeInstanceOf(TicketNotBillableError);
		await expect(facade().resolveBillableTicket(row({ serviceCost: 0 }).id)).rejects.toBeInstanceOf(TicketNotBillableError);
		await expect(facade().resolveBillableTicket(row({ customerId: null }).id)).rejects.toBeInstanceOf(TicketNotBillableError);
		await expect(facade().resolveBillableTicket(crypto.randomUUID())).rejects.toBeInstanceOf(TicketNotFoundError);
	});
});

describe('BE-3-6 tickets of a project (ERP-0328)', () => {
	test('the list filters by projectId; the contract accepts only a uuid', async () => {
		const onProject = await open({ serialNumber: 'SG-1' });
		await open({ serialNumber: 'UNKNOWN' });
		const query = ticketListQuerySchema.parse({ projectId: PROJECT });
		expect((await service.list(cs, query)).data.map((row) => row.id)).toEqual([onProject.id]);
		expect(() => ticketListQuerySchema.parse({ projectId: 'PRJ-1' })).toThrow();
	});

	test('the exported contract tells the project module whether a ticket names the project', async () => {
		const exported = new ExportedTicketService({
			findById: async () => null,
			hasProjectTickets: async (projectId: string) => tickets.some((row) => row.projectId === projectId),
		});
		expect(await exported.hasProjectTickets(PROJECT)).toBe(false);
		await open({ serialNumber: 'SG-1' });
		expect(await exported.hasProjectTickets(PROJECT)).toBe(true);
	});
});
