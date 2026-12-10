/**
 * Employee advances and settlements (ERP-0144, M09-7): K1 approvals with the
 * owner's audited self-approval, one-step settlement approval (RO5), the
 * active-project-task rule (KL-10), the unsettled-advance rule (FU12), the
 * settlement journal and the payment contract.
 */
import 'reflect-metadata';
import { describe, expect, test } from 'bun:test';
import { EmployeeAdvanceService } from '../../src/app/finance/services/employee-advance.service';
import {
	AdvanceNoActiveTaskError,
	AdvanceSameActorError,
	AdvanceStateError,
	AdvanceUnsettledError,
	EmployeeAdvanceNotFoundError,
	ExpenseSettlementNotFoundError,
	SettlementAdvanceError,
} from '../../src/app/finance/errors/advance.errors';
import { ExpenseClaimAccountError, ExpenseClaimEmployeeError } from '../../src/app/finance/errors/expense.errors';
import {
	TravelNoProjectTaskError,
	TravelProjectRequiredError,
	TravelReasonRequiredError,
	TravelReceiptFileError,
	TravelReceiptRequiredError,
} from '../../src/app/finance/errors/travel.errors';
import { TravelSettingService } from '../../src/app/finance/services/travel-setting.service';
import { checkTravelLimits } from '../../src/app/finance/utils/travel-limit.util';
import type { TravelCategory } from '@drizzle/schemas/finance.schema';

const rp = (rupiah: number) => rupiah * 100;
const as = (user: string, roles: string[] = ['member']) => ({ organizationId: 'org-1', actorUserId: user, roles, actorEmail: `${user}@example.com` });
const owner = (user = 'aqim') => as(user, ['owner', 'hr']);

type TEmployee = { id: string; organizationId: string; employmentStatus: string; userId: string | null };

type TLimit = { travelCategory: TravelCategory; unit: 'per_line' | 'per_day' | 'per_night'; limitAmount: number };

/** M09-19: the real travel service over fakes (limits, storage, the project_cogs rule). */
function travelService(limits: TLimit[], stored: string[]) {
	return new TravelSettingService(
		{
			findSettings: async () => null,
			listLimits: async () => limits.map((limit, index) => ({ id: `lim-${index}`, ...limit })) as never,
			saveSettings: async () => ({}) as never,
			insertLimit: async () => undefined,
			updateLimit: async () => undefined,
			removeLimit: async () => undefined,
		},
		{ run: <T>(work: (tx: never) => Promise<T>) => work('tx-1' as never) } as never,
		{
			put: async (key: string) => {
				stored.push(key);
			},
			presignGet: (key: string) => `https://files.test/${key}`,
		},
		{
			resolveAccountId: async (_o: string, lookup: { role: string; discriminatorValue?: string | null }) =>
				`acc-${lookup.role}-${lookup.discriminatorValue}`,
		},
		{
			findAccountById: async (_o: string, id: string) =>
				({ id, code: id === 'acc-project_cogs-travel_ticket' ? '5-1210' : '5-1200', accountType: 'expense', isActive: true, isPostable: true }) as never,
		},
	);
}

/** A JPEG receipt (the type is sniffed from the first bytes). */
const jpeg = (name = 'nota.jpg') => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70])], name, { type: 'image/jpeg' });

function harness(
	options: {
		employees?: TEmployee[];
		activeTasks?: Array<{ userId: string; projectId: string }>;
		projectTasks?: Array<{ userId: string; projectId: string }>;
		limits?: TLimit[];
	} = {},
) {
	const advances = new Map<string, Record<string, any>>();
	const settlements = new Map<string, Record<string, any>>();
	const items: Array<Record<string, any>> = [];
	const posted: Array<{ lines: Array<Record<string, any>>; eventType: string }> = [];
	const audited: Array<{ entry: Record<string, any>; tx: unknown }> = [];
	const taskQueries: Array<{ employeeId: string }> = [];
	const employees = new Map(
		(options.employees ?? [{ id: 'emp-1', organizationId: 'org-1', employmentStatus: 'active', userId: 'fahri' }]).map((row) => [row.id, row]),
	);
	const activeTasks = [...(options.activeTasks ?? [{ userId: 'fahri', projectId: 'prj-1' }])];
	const projectTasks = [...(options.projectTasks ?? activeTasks)];
	const projectCosts: Array<Record<string, any>> = [];
	const stored: string[] = [];
	let seq = 0;
	const service = new EmployeeAdvanceService(
		{
			paginateAdvances: async (_o: string, query?: { employeeId?: string }) =>
				({ data: [...advances.values()].filter((row) => !query?.employeeId || row.employeeId === query.employeeId), meta: {} }) as never,
			findAdvance: async (_o: string, id: string) => (advances.get(id) ?? null) as never,
			findDisbursedAdvanceOfEmployee: async (_o: string, employeeId: string, exceptId?: string) =>
				([...advances.values()].find((row) => row.employeeId === employeeId && row.status === 'disbursed' && row.id !== exceptId) ?? null) as never,
			insertAdvance: async (row: Record<string, unknown>) => {
				const created = { ...row, id: `adv-${++seq}` };
				advances.set(created.id, created);
				return created as never;
			},
			updateAdvance: async (_o: string, id: string, patch: Record<string, unknown>) => Object.assign(advances.get(id)!, patch) as never,
			paginateSettlements: async () => ({ data: [], meta: {} }) as never,
			findSettlement: async (_o: string, id: string) => (settlements.get(id) ?? null) as never,
			listSettlementsForAdvance: async (_o: string, advanceId: string) => [...settlements.values()].filter((s) => s.employeeAdvanceId === advanceId) as never,
			insertSettlement: async (row: Record<string, unknown>) => {
				const created = { advanceOffsetAmount: 0, payableAmount: 0, paidAmount: 0, ...row, id: `set-${++seq}` };
				settlements.set(created.id, created);
				return created as never;
			},
			updateSettlement: async (_o: string, id: string, patch: Record<string, unknown>) => Object.assign(settlements.get(id)!, patch) as never,
			listSettlementItems: async (_o: string, id: string) => items.filter((item) => item.expenseSettlementId === id) as never,
			insertSettlementItems: async (rows: Array<Record<string, unknown>>) => {
				items.push(...rows);
				return rows as never;
			},
		},
		{ run: <T>(work: (tx: never) => Promise<T>) => work('tx-1' as never) } as never,
		{ next: async (type: string) => `${type}-${seq + 1}` },
		{
			findAccountByCode: async (_o: string, code: string) =>
				/^[56]-/.test(code) ? ({ id: `acc-${code}`, accountType: 'expense', isActive: true, isPostable: true } as never) : null,
		},
		{ resolveAccountId: async (_o: string, lookup: { role: string }) => `acc-${lookup.role}` },
		{
			post: async (_tx: unknown, input: never) => {
				posted.push(input);
				return { entry: { id: 'je-set' } } as never;
			},
		} as never,
		{ findEmployeeById: async (id: string) => (employees.get(id) ?? null) as never },
		{
			// Every task project is active in these tests.
			activeProjectsOf: async (ids: string[]) => ids.map((id) => ({ id, code: id, title: id })),
			recordTravelCosts: async (rows: Array<Record<string, any>>, tx: unknown) => {
				projectCosts.push(...rows.map((row) => ({ ...row, tx })));
			},
		},
		{
			recordInTx: async (entry: never, tx: unknown) => {
				audited.push({ entry, tx });
			},
		},
		travelService(options.limits ?? [], stored),
		// ADR-0035: the task module facade, keyed by employee; the fixtures name the login.
		{
			activeTaskProjects: async (employeeId: string) => {
				taskQueries.push({ employeeId });
				const userId = employees.get(employeeId)?.userId;
				return userId ? activeTasks.filter((task) => task.userId === userId).map((task) => task.projectId) : [];
			},
			hasTaskInProject: async (employeeId: string, projectId: string) => {
				const userId = employees.get(employeeId)?.userId;
				return !!userId && projectTasks.some((task) => task.userId === userId && task.projectId === projectId);
			},
		},
	);
	return { service, advances, settlements, items, posted, audited, taskQueries, activeTasks, projectCosts, stored };
}

type THarness = ReturnType<typeof harness>;

const request = (h: THarness, by = as('fahri'), overrides: Record<string, unknown> = {}) =>
	h.service.createAdvance(by, {
		employeeId: 'emp-1',
		projectId: 'prj-1',
		amount: rp(2_000_000),
		requestDate: '2026-11-02',
		purpose: 'Instalasi akses kontrol di Bandung',
		...overrides,
	} as never);

async function disbursedAdvance(h: THarness, amount = rp(2_000_000)) {
	const advance = await request(h, as('fahri'), { amount });
	await h.service.submitAdvance(as('fahri'), advance.id);
	await expect(h.service.approveAdvance(as('fahri'), advance.id)).rejects.toThrow(AdvanceSameActorError);
	await h.service.approveAdvance(owner(), advance.id);
	expect(await h.service.payable('org-1', 'employee_advance', advance.id, 'out')).toEqual({ outstanding: amount, exact: true, employeeId: 'emp-1' });
	await h.service.applyPayment('org-1', 'employee_advance', advance.id, 'out', amount, 'pay-1', {} as never);
	return advance;
}

const settle = (h: THarness, advanceId: string, amounts: number[], by = as('fahri')) =>
	h.service.createSettlement(by, {
		employeeAdvanceId: advanceId,
		settlementDate: '2026-11-20',
		notes: null,
		items: amounts.map((amount, index) => ({
			expenseDate: '2026-11-10',
			categoryCode: index === 0 ? '6-2100' : '6-2200',
			description: null,
			amount,
			taxAmount: 0,
		})),
	});

/** RO5: Fahri submits, Aqim approves once; nobody verifies. */
async function approve(h: THarness, id: string) {
	await h.service.submitSettlement(as('fahri'), id);
	return h.service.approveSettlement(owner(), id);
}

describe('employee advances', () => {
	test('approved advance is disbursed by a payment; only disbursed advances settle', async () => {
		const h = harness();
		const advance = await disbursedAdvance(h);
		expect(h.advances.get(advance.id)).toMatchObject({ status: 'disbursed', paymentId: 'pay-1', approvedBy: 'aqim' });
		await expect(h.service.cancelAdvance(owner(), advance.id)).rejects.toThrow(AdvanceStateError);
		expect(await h.service.payable('org-1', 'employee_advance', advance.id, 'out')).toBeNull();
		expect(h.audited).toHaveLength(0);
	});

	test('expenses below the advance offset it; the employee returns the rest by receipt', async () => {
		const h = harness();
		const advance = await disbursedAdvance(h);
		const settlement = await settle(h, advance.id, [rp(1_200_000), rp(300_000)]);
		await expect(settle(h, advance.id, [rp(1)])).rejects.toThrow(SettlementAdvanceError);
		const approved = await approve(h, settlement.id);
		expect(approved).toMatchObject({ status: 'approved', approvedBy: 'aqim', advanceOffsetAmount: rp(1_500_000), payableAmount: 0, journalEntryId: 'je-set' });
		expect(h.posted[0]!.eventType).toBe('finance.advance_settled');
		expect(h.posted[0]!.lines).toEqual([
			{ accountId: 'acc-6-2100', debit: rp(1_200_000), credit: 0, projectId: 'prj-1' },
			{ accountId: 'acc-6-2200', debit: rp(300_000), credit: 0, projectId: 'prj-1' },
			{ accountId: 'acc-employee_advance', debit: 0, credit: rp(1_500_000), partyType: 'employee', partyId: 'emp-1' },
		]);
		expect(h.advances.get(advance.id)).toMatchObject({ settledAmount: rp(1_500_000), status: 'disbursed' });
		expect(await h.service.payable('org-1', 'employee_advance', advance.id, 'in')).toEqual({ outstanding: rp(500_000), exact: false, employeeId: 'emp-1' });
		await h.service.applyPayment('org-1', 'employee_advance', advance.id, 'in', rp(500_000), 'pay-2', {} as never);
		expect(h.advances.get(advance.id)).toMatchObject({ settledAmount: rp(2_000_000), status: 'settled' });
	});

	test('expenses above the advance: the excess is owed to the employee and paid out', async () => {
		const h = harness();
		const advance = await disbursedAdvance(h, rp(1_000_000));
		const settlement = await settle(h, advance.id, [rp(1_250_000)]);
		await approve(h, settlement.id);
		expect(h.posted[0]!.lines.slice(-2)).toEqual([
			{ accountId: 'acc-employee_advance', debit: 0, credit: rp(1_000_000), partyType: 'employee', partyId: 'emp-1' },
			{ accountId: 'acc-claim_payable', debit: 0, credit: rp(250_000), partyType: 'employee', partyId: 'emp-1' },
		]);
		expect(h.advances.get(advance.id)!.status).toBe('settled');
		expect(await h.service.payable('org-1', 'expense_settlement', settlement.id, 'out')).toEqual({ outstanding: rp(250_000), exact: false, employeeId: 'emp-1' });
		await h.service.applyPayment('org-1', 'expense_settlement', settlement.id, 'out', rp(250_000), 'pay-3', {} as never);
		expect(h.settlements.get(settlement.id)).toMatchObject({ status: 'paid', paidAmount: rp(250_000), paymentId: 'pay-3' });
	});

	test('a settlement line must use an active expense account', async () => {
		const h = harness();
		const advance = await disbursedAdvance(h);
		await expect(
			h.service.createSettlement(as('fahri'), {
				employeeAdvanceId: advance.id,
				settlementDate: '2026-11-20',
				notes: null,
				items: [{ expenseDate: '2026-11-10', categoryCode: '1-1110', description: null, amount: 1, taxAmount: 0 }],
			}),
		).rejects.toThrow(ExpenseClaimAccountError);
	});
});

describe('M09-7 one-step settlement (RO5)', () => {
	test('a submitted settlement is approved in one step; a draft is not', async () => {
		const h = harness();
		const advance = await disbursedAdvance(h);
		const settlement = await settle(h, advance.id, [rp(500_000)]);
		await expect(h.service.approveSettlement(owner(), settlement.id)).rejects.toThrow(AdvanceStateError);
		await h.service.submitSettlement(as('fahri'), settlement.id);
		const approved = await h.service.approveSettlement(owner(), settlement.id);
		expect(approved).toMatchObject({ status: 'approved', approvedBy: 'aqim', advanceOffsetAmount: rp(500_000) });
		expect(approved.verifiedBy ?? null).toBeNull();
		expect(h.posted).toHaveLength(1);
	});

	test('a submitted settlement can be rejected; an approved one cannot', async () => {
		const h = harness();
		const advance = await disbursedAdvance(h);
		const first = await settle(h, advance.id, [rp(500_000)]);
		await h.service.submitSettlement(as('fahri'), first.id);
		expect(await h.service.rejectSettlement(owner(), first.id)).toMatchObject({ status: 'rejected' });
		const second = await settle(h, advance.id, [rp(400_000)]);
		await approve(h, second.id);
		await expect(h.service.rejectSettlement(owner(), second.id)).rejects.toThrow(AdvanceStateError);
	});

	test('the submitter approves their own settlement only as the owner, audited in the transaction', async () => {
		const h = harness({
			employees: [
				{ id: 'emp-1', organizationId: 'org-1', employmentStatus: 'active', userId: 'fahri' },
				{ id: 'emp-2', organizationId: 'org-1', employmentStatus: 'active', userId: 'bilal' },
			],
			activeTasks: [
				{ userId: 'fahri', projectId: 'prj-1' },
				{ userId: 'bilal', projectId: 'prj-2' },
			],
		});
		const advance = await disbursedAdvance(h);
		const settlement = await settle(h, advance.id, [rp(300_000)]);
		await h.service.submitSettlement(as('agus', ['project_manager', 'technician']), settlement.id);
		await expect(h.service.approveSettlement(as('agus', ['project_manager', 'technician']), settlement.id)).rejects.toThrow(AdvanceSameActorError);
		expect(h.posted).toHaveLength(0);

		const own = await settle(h, (await disbursedAdvanceFor(h)).id, [rp(100_000)]);
		await h.service.submitSettlement(owner(), own.id);
		await h.service.approveSettlement(owner(), own.id);
		expect(h.audited).toEqual([
			{
				entry: {
					actor: { userId: 'aqim', email: 'aqim@example.com' },
					action: 'expense_settlement.approved',
					targetType: 'expense_settlement',
					targetId: own.id,
					organizationId: 'org-1',
					meta: { code: own.code, advanceCode: expect.any(String), self_approved: true },
				},
				tx: 'tx-1',
			},
		]);
	});
});

/** A second employee's disbursed advance (FU12 is per employee). */
async function disbursedAdvanceFor(h: THarness) {
	const advance = await request(h, owner(), { employeeId: 'emp-2', projectId: null });
	await h.service.submitAdvance(owner(), advance.id);
	await h.service.approveAdvance(as('bella', ['finance']), advance.id);
	await h.service.applyPayment('org-1', 'employee_advance', advance.id, 'out', advance.amount, 'pay-9', {} as never);
	return advance;
}

describe('M09-7 K1 on advances (OB9)', () => {
	test('the owner approves an advance they created; the self-approval is audited', async () => {
		const h = harness();
		const advance = await request(h, owner());
		await h.service.submitAdvance(owner(), advance.id);
		const approved = await h.service.approveAdvance(owner(), advance.id);
		expect(approved).toMatchObject({ status: 'approved', requestedBy: 'aqim', approvedBy: 'aqim' });
		expect(h.audited).toEqual([
			{
				entry: {
					actor: { userId: 'aqim', email: 'aqim@example.com' },
					action: 'cash_advance.approved',
					targetType: 'cash_advance',
					targetId: advance.id,
					organizationId: 'org-1',
					meta: { code: advance.code, self_approved: true },
				},
				tx: 'tx-1',
			},
		]);
	});

	test('anyone else approving their own advance is refused; a second person is not audited', async () => {
		const h = harness();
		const advance = await request(h, as('agus', ['project_manager']));
		await h.service.submitAdvance(as('agus', ['project_manager']), advance.id);
		await expect(h.service.approveAdvance(as('agus', ['project_manager']), advance.id)).rejects.toThrow(AdvanceSameActorError);
		expect(h.advances.get(advance.id)!.status).toBe('submitted');
		await h.service.approveAdvance(owner(), advance.id);
		expect(h.advances.get(advance.id)!.status).toBe('approved');
		expect(h.audited).toHaveLength(0);
	});

	test('only a submitted advance is approved', async () => {
		const h = harness();
		const advance = await request(h);
		await expect(h.service.approveAdvance(owner(), advance.id)).rejects.toThrow(AdvanceStateError);
	});
});

describe('M09-7 who may hold an advance (KL-10, FU12)', () => {
	const people: TEmployee[] = [
		{ id: 'emp-1', organizationId: 'org-1', employmentStatus: 'active', userId: 'fahri' },
		{ id: 'emp-2', organizationId: 'org-1', employmentStatus: 'active', userId: 'bilal' },
		{ id: 'emp-3', organizationId: 'org-1', employmentStatus: 'active', userId: 'jamil' },
		{ id: 'emp-fl', organizationId: 'org-1', employmentStatus: 'active', userId: null },
		{ id: 'emp-x', organizationId: 'org-1', employmentStatus: 'terminated', userId: 'ex' },
	];
	const tasks = [
		{ userId: 'fahri', projectId: 'prj-1' },
		{ userId: 'bilal', projectId: 'prj-2' },
	];

	test('an employee without an active project task is refused, whoever creates the advance', async () => {
		const h = harness({ employees: people, activeTasks: tasks });
		await expect(request(h, as('jamil'), { employeeId: 'emp-3', projectId: null })).rejects.toThrow(AdvanceNoActiveTaskError);
		await expect(request(h, owner(), { employeeId: 'emp-3', projectId: null })).rejects.toThrow(AdvanceNoActiveTaskError);
		await expect(request(h, owner(), { employeeId: 'emp-fl', projectId: null })).rejects.toThrow(AdvanceNoActiveTaskError);
		await expect(request(h, owner(), { employeeId: 'emp-x', projectId: null })).rejects.toThrow(ExpenseClaimEmployeeError);
		expect(h.advances.size).toBe(0);
	});

	test('the task must be in the advance project when it names one', async () => {
		const h = harness({ employees: people, activeTasks: tasks });
		await expect(request(h, owner(), { employeeId: 'emp-2', projectId: 'prj-1' })).rejects.toThrow(AdvanceNoActiveTaskError);
		const ok = await request(h, owner(), { employeeId: 'emp-2', projectId: 'prj-2' });
		const anyProject = await request(h, owner(), { employeeId: 'emp-2', projectId: null });
		expect([ok.status, anyProject.status]).toEqual(['draft', 'draft']);
		expect(h.taskQueries.slice(-3)).toEqual([{ employeeId: 'emp-2' }, { employeeId: 'emp-2' }, { employeeId: 'emp-2' }]);
	});

	test('submitting checks the task again', async () => {
		const h = harness({ employees: people, activeTasks: tasks });
		const advance = await request(h);
		h.activeTasks.splice(0, 1);
		await expect(h.service.submitAdvance(as('fahri'), advance.id)).rejects.toThrow(AdvanceNoActiveTaskError);
		expect(h.advances.get(advance.id)!.status).toBe('draft');
	});

	test('a disbursed, unsettled advance blocks a new one until it is settled', async () => {
		const h = harness({ employees: people, activeTasks: tasks });
		const pending = await request(h);
		const first = await disbursedAdvance(h, rp(1_000_000));
		const blocked = await request(h).catch((error: unknown) => error);
		expect(blocked).toBeInstanceOf(AdvanceUnsettledError);
		expect((blocked as AdvanceUnsettledError).params).toEqual({ code: first.code });
		await expect(h.service.submitAdvance(as('fahri'), pending.id)).rejects.toThrow(AdvanceUnsettledError);
		const settlement = await settle(h, first.id, [rp(1_000_000)]);
		await approve(h, settlement.id);
		expect(h.advances.get(first.id)!.status).toBe('settled');
		expect((await h.service.submitAdvance(as('fahri'), pending.id)).status).toBe('submitted');
		expect((await request(h)).status).toBe('draft');
	});
});

describe('PH-PORTAL own advances in the employee portal (RO6, KL-10)', () => {
	const people: TEmployee[] = [
		{ id: 'emp-1', organizationId: 'org-1', employmentStatus: 'active', userId: 'fahri' },
		{ id: 'emp-3', organizationId: 'org-1', employmentStatus: 'active', userId: 'jamil' },
	];
	const fahri = { organizationId: 'org-1', actorUserId: 'fahri', actorEmail: 'fahri@example.com' };
	const body = { projectId: 'prj-1', amount: rp(500_000), purpose: 'Bensin dan makan di lokasi' };

	test('a request is created and submitted to the owner in one step, dated today, for the caller', async () => {
		const h = harness({ employees: people });
		const advance = await h.service.requestOwnAdvance(fahri, 'emp-1', body);
		expect(advance).toMatchObject({ status: 'submitted', employeeId: 'emp-1', requestedBy: 'fahri', projectId: 'prj-1' });
		expect(advance.submittedAt).toBeInstanceOf(Date);
		expect(advance.requestDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		// The owner approves it as usual (K1: someone other than the requester).
		expect((await h.service.approveAdvance(owner(), advance.id)).status).toBe('approved');
	});

	test('without an open project task the request is refused and nothing is stored (KL-10)', async () => {
		const h = harness({ employees: people });
		await expect(h.service.requestOwnAdvance(as('jamil'), 'emp-3', { ...body, projectId: null })).rejects.toThrow(
			AdvanceNoActiveTaskError,
		);
		expect(h.advances.size).toBe(0);
	});

	test('the list holds only the caller own advances', async () => {
		const h = harness({ employees: people, activeTasks: [{ userId: 'fahri', projectId: 'prj-1' }] });
		await h.service.requestOwnAdvance(fahri, 'emp-1', body);
		await request(h, owner(), { employeeId: 'emp-1', projectId: null });
		h.advances.set('adv-other', { id: 'adv-other', employeeId: 'emp-3', status: 'submitted' });
		const mine = await h.service.listOwnAdvances('org-1', 'emp-1', { page: 1, limit: 20 });
		expect(mine.data.map((row) => row.employeeId)).toEqual(['emp-1', 'emp-1']);
	});

	test('the employee withdraws a request until the owner approves it; another person advance is not found', async () => {
		const h = harness({ employees: people });
		const first = await h.service.requestOwnAdvance(fahri, 'emp-1', body);
		expect((await h.service.cancelOwnAdvance(fahri, 'emp-1', first.id)).status).toBe('cancelled');

		const second = await h.service.requestOwnAdvance(fahri, 'emp-1', body);
		await h.service.approveAdvance(owner(), second.id);
		await expect(h.service.cancelOwnAdvance(fahri, 'emp-1', second.id)).rejects.toThrow(AdvanceStateError);

		const third = await h.service.requestOwnAdvance(fahri, 'emp-1', body);
		await expect(h.service.cancelOwnAdvance(as('jamil'), 'emp-3', third.id)).rejects.toThrow(EmployeeAdvanceNotFoundError);
		expect(h.advances.get(third.id)!.status).toBe('submitted');
	});
});

describe('M09-19 travel settlement from the employee portal (BP-1, BP-3, BP-4)', () => {
	const fahriCtx = { organizationId: 'org-1', actorUserId: 'fahri', actorEmail: 'fahri@example.com' };
	const fahri = { id: 'emp-1', userId: 'fahri' };
	const hotelLimit: TLimit = { travelCategory: 'accommodation', unit: 'per_night', limitAmount: rp(400_000) };
	const hotel = (overrides: Record<string, unknown> = {}) => ({
		expenseDate: '2026-11-10',
		travelCategory: 'accommodation' as const,
		transportKind: null,
		nights: 1,
		description: 'Hotel Bandung',
		amount: rp(500_000),
		overLimitReason: null,
		...overrides,
	});
	const meal = { expenseDate: '2026-11-10', travelCategory: 'meal' as const, transportKind: null, nights: null, description: 'Konsumsi tim', amount: rp(80_000), overLimitReason: null };

	test('UAT 2: a hotel night over the limit needs a reason; with it the line is flagged and submitted in one step', async () => {
		const h = harness({ limits: [hotelLimit] });
		const advance = await disbursedAdvance(h);
		const receipts = new Map([[0, jpeg()]]);
		await expect(
			h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, { projectId: null, notes: null, items: [hotel()] }, receipts),
		).rejects.toThrow(TravelReasonRequiredError);
		await expect(
			h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, { projectId: null, notes: null, items: [hotel({ overLimitReason: 'pendek' })] }, receipts),
		).rejects.toThrow(TravelReasonRequiredError);
		expect(h.settlements.size).toBe(0);
		expect(h.stored).toHaveLength(0);

		const settlement = await h.service.settleOwnAdvance(
			fahriCtx,
			fahri,
			advance.id,
			{ projectId: null, notes: null, items: [hotel({ overLimitReason: 'Hotel terdekat lokasi penuh, sisa kamar ini' })] },
			receipts,
		);
		expect(settlement).toMatchObject({ status: 'submitted', submittedBy: 'fahri', projectId: 'prj-1', employeeId: 'emp-1', totalAmount: rp(500_000) });
		expect(settlement.items[0]).toMatchObject({
			travelCategory: 'accommodation',
			nights: 1,
			isOverLimit: true,
			limitAmount: rp(400_000),
			overLimitReason: 'Hotel terdekat lokasi penuh, sisa kamar ini',
			categoryCode: '5-1200',
			receiptFileName: 'nota.jpg',
			receiptContentType: 'image/jpeg',
			isAdvanceOffset: true,
			projectId: 'prj-1',
		});
		expect(h.stored).toEqual([expect.stringMatching(new RegExp(`^finance/settlements/${advance.id}/.+\\.jpg$`))]);
		expect(settlement.items[0]!.receiptUrl).toBe(`https://files.test/${h.stored[0]}`);
	});

	test('every line but a meal needs a receipt photo, sniffed from its content', async () => {
		const h = harness({ limits: [hotelLimit] });
		const advance = await disbursedAdvance(h);
		const input = { projectId: null, notes: null, items: [meal, hotel({ amount: rp(350_000) })] };
		await expect(h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, input, new Map())).rejects.toThrow(TravelReceiptRequiredError);
		const text = new File(['not an image'], 'nota.txt');
		await expect(h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, input, new Map([[1, text]]))).rejects.toThrow(TravelReceiptFileError);
		const settlement = await h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, input, new Map([[1, jpeg()]]));
		expect(settlement.items.map((item) => [item.travelCategory, item.isOverLimit, item.receiptStorageKey !== null])).toEqual([
			['meal', false, false],
			['accommodation', false, true],
		]);
	});

	test('UAT 3: the owner approves; every travel line becomes a project cost of the person, carrying the settlement journal', async () => {
		const h = harness({ limits: [hotelLimit] });
		const advance = await disbursedAdvance(h);
		const settlement = await h.service.settleOwnAdvance(
			fahriCtx,
			fahri,
			advance.id,
			{
				projectId: null,
				notes: null,
				items: [
					hotel({ overLimitReason: 'Hotel terdekat lokasi penuh, sisa kamar ini' }),
					{ ...meal, travelCategory: 'transport' as const, transportKind: 'toll' as const, description: 'Tol Cipularang', amount: rp(60_000) },
				],
			},
			new Map([
				[0, jpeg()],
				[1, jpeg('tol.jpg')],
			]),
		);
		await expect(h.service.approveSettlement(as('fahri'), settlement.id)).rejects.toThrow(AdvanceSameActorError);
		expect(h.projectCosts).toHaveLength(0);
		const approved = await h.service.approveSettlement(owner(), settlement.id);
		expect(approved).toMatchObject({ status: 'approved', advanceOffsetAmount: rp(560_000), journalEntryId: 'je-set' });
		expect(h.posted[0]!.lines[0]).toEqual({ accountId: 'acc-5-1200', debit: rp(560_000), credit: 0, projectId: 'prj-1' });
		expect(h.projectCosts).toEqual([
			expect.objectContaining({
				projectId: 'prj-1',
				category: 'accommodation',
				transportKind: null,
				employeeId: 'emp-1',
				costDate: '2026-11-10',
				amount: rp(500_000),
				paymentSource: 'employee_advance',
				sourceType: 'expense_settlement',
				reference: settlement.code,
				journalEntryId: 'je-set',
				actorUserId: 'aqim',
				receipt: expect.objectContaining({ fileName: 'nota.jpg', contentType: 'image/jpeg' }),
				tx: 'tx-1',
			}),
			expect.objectContaining({ category: 'transport', transportKind: 'toll', amount: rp(60_000) }),
		]);
	});

	test('a plain ERP settlement records no project cost', async () => {
		const h = harness();
		const advance = await disbursedAdvance(h);
		const settlement = await settle(h, advance.id, [rp(300_000)]);
		await approve(h, settlement.id);
		expect(h.projectCosts).toHaveLength(0);
	});

	test('an advance without a project: the employee names one where they hold a task', async () => {
		const h = harness({
			activeTasks: [{ userId: 'fahri', projectId: 'prj-1' }],
			projectTasks: [
				{ userId: 'fahri', projectId: 'prj-1' },
				{ userId: 'fahri', projectId: 'prj-old' },
			],
		});
		const advance = await request(h, as('fahri'), { projectId: null });
		await h.service.submitAdvance(as('fahri'), advance.id);
		await h.service.approveAdvance(owner(), advance.id);
		await h.service.applyPayment('org-1', 'employee_advance', advance.id, 'out', advance.amount, 'pay-1', {} as never);
		const items = [meal];
		await expect(h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, { projectId: null, notes: null, items }, new Map())).rejects.toThrow(
			TravelProjectRequiredError,
		);
		await expect(
			h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, { projectId: 'prj-other', notes: null, items }, new Map()),
		).rejects.toThrow(TravelNoProjectTaskError);
		// A finished task still counts: the trip may be over by now.
		const settlement = await h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, { projectId: 'prj-old', notes: null, items }, new Map());
		expect(settlement.projectId).toBe('prj-old');
		await h.service.approveSettlement(owner(), settlement.id);
		expect(h.projectCosts[0]).toMatchObject({ projectId: 'prj-old', category: 'meal' });
		expect(h.posted[0]!.lines[0]).toMatchObject({ projectId: 'prj-old' });
	});

	test('only the employee own disbursed advance, once; the employee withdraws it before the decision', async () => {
		const h = harness({
			employees: [
				{ id: 'emp-1', organizationId: 'org-1', employmentStatus: 'active', userId: 'fahri' },
				{ id: 'emp-3', organizationId: 'org-1', employmentStatus: 'active', userId: 'jamil' },
			],
		});
		const advance = await disbursedAdvance(h);
		const input = { projectId: null, notes: null, items: [meal] };
		await expect(h.service.settleOwnAdvance(as('jamil'), { id: 'emp-3', userId: 'jamil' }, advance.id, input, new Map())).rejects.toThrow(
			EmployeeAdvanceNotFoundError,
		);
		const first = await h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, input, new Map());
		await expect(h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, input, new Map())).rejects.toThrow(SettlementAdvanceError);
		await expect(h.service.cancelOwnSettlement(as('jamil'), 'emp-3', first.id)).rejects.toThrow(ExpenseSettlementNotFoundError);
		expect((await h.service.cancelOwnSettlement(fahriCtx, 'emp-1', first.id)).status).toBe('cancelled');
		expect((await h.service.settleOwnAdvance(fahriCtx, fahri, advance.id, input, new Map())).status).toBe('submitted');
		await expect(h.service.getOwnSettlement('org-1', 'emp-3', first.id)).rejects.toThrow(ExpenseSettlementNotFoundError);
	});
});

describe('M09-19 travel limit check (BP-4)', () => {
	test('per line, per night x nights, and per day over the lines of one date', () => {
		const verdicts = checkTravelLimits(
			[
				{ expenseDate: '2026-11-10', travelCategory: 'accommodation', nights: 2, amount: rp(800_000) },
				{ expenseDate: '2026-11-10', travelCategory: 'accommodation', nights: 2, amount: rp(800_000) + 1 },
				{ expenseDate: '2026-11-10', travelCategory: 'transport', nights: null, amount: rp(200_000) },
				{ expenseDate: '2026-11-10', travelCategory: 'transport', nights: null, amount: rp(150_000) },
				{ expenseDate: '2026-11-11', travelCategory: 'transport', nights: null, amount: rp(250_000) },
				{ expenseDate: '2026-11-11', travelCategory: 'travel_ticket', nights: null, amount: rp(2_000_001) },
				{ expenseDate: '2026-11-11', travelCategory: 'other', nights: null, amount: rp(9_000_000) },
			],
			[
				{ travelCategory: 'accommodation', unit: 'per_night', limitAmount: rp(400_000) },
				{ travelCategory: 'transport', unit: 'per_day', limitAmount: rp(300_000) },
				{ travelCategory: 'travel_ticket', unit: 'per_line', limitAmount: rp(2_000_000) },
			],
		);
		expect(verdicts).toEqual([
			{ limitAmount: rp(800_000), isOverLimit: false },
			{ limitAmount: rp(800_000), isOverLimit: true },
			{ limitAmount: rp(300_000), isOverLimit: true },
			{ limitAmount: rp(300_000), isOverLimit: true },
			{ limitAmount: rp(300_000), isOverLimit: false },
			{ limitAmount: rp(2_000_000), isOverLimit: true },
			{ limitAmount: null, isOverLimit: false },
		]);
	});
});
