/**
 * Projects (M07 part 1, ADR-0011 step 6a): created with their sales order
 * (BE-3-6, ERP-0328) with the default checklist of their kind, record
 * visibility, the closing evidence rule per kind, task and file permissions,
 * and costs only with `project:read_cost` (direct costs + shipped material
 * value). Also the project contract Sale uses (`ExportedProjectService`):
 * create, join, release, kind change and the sales summary.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type {
	TCostSelect,
	TEvidenceSelect,
	TProjectSelect,
	TTaskSelect,
} from '@drizzle/schemas/project.schema';
import { PROJECT_STAGES } from '@drizzle/schemas/project.schema';
import type { TOrderSelect } from '@drizzle/schemas/sale.schema';
import type { IProjectRepository } from '../../src/app/project/contracts/project.repository.interface';
import {
	ProjectCostFinanceSourceError,
	ProjectCostLaborError,
	ProjectEvidenceMissingError,
	ProjectFileError,
	ProjectForbiddenError,
	ProjectKindChangeBlockedError,
	ProjectNotActiveError,
	ProjectNotFoundError,
	ProjectNotJoinableError,
	ProjectPicRequiredError,
	ProjectStaffError,
	ProjectStageNotForKindError,
} from '../../src/app/project/errors/project.errors';
import { ExportedProjectService, type TOrderForProject } from '../../src/app/project/services/exported-project.service';
import { costBodySchema } from '../../src/app/project/contracts/project.contract';
import { ProjectService, type TProjectContext } from '../../src/app/project/services/project.service';
import { ProjectLookupService } from '../../src/app/project/services/project-lookup.service';

const SO = '0190a1b2-0000-7000-8000-00000000a001';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

const pm: TProjectContext = { organizationId: 'org', actorUserId: 'pm', canViewAll: true, canSeeCost: true, canAssignTasks: true, canManage: true };
const tech: TProjectContext = { organizationId: 'org', actorUserId: 'tech', canViewAll: false, canSeeCost: false, canAssignTasks: false, canManage: false };

let rows: TProjectSelect[];
let tasks: TTaskSelect[];
let evidence: TEvidenceSelect[];
let costs: TCostSelect[];
let roles: Record<string, string>;
/** B-45: active employees with a login, as the HR contract lists them. */
let employeeWorkers: { userId: string; employeeId: string; name: string; placement: string; employmentType: string }[];
let stored: string[];
let journals: Array<Array<Record<string, unknown>>> = [];
let reversals: string[] = [];
let service: ProjectService;
let exported: ExportedProjectService;
/** Leads by id with their owner (first PIC rule). */
let leads: Record<string, { id: string; ownerUserId: string | null; reference: string | null; status: string }>;
/** What the sale contracts return for the sales summary. */
let projectOrders: unknown[];
let orderInvoices: unknown[];
let ticketsOnProject: Set<string>;
/** B-35: what the service handed to the notification contract. */
let notified: Array<{ userIds: string[]; templateCode: string; variables?: Record<string, string>; sourceId?: string }>;

const order = {
	id: SO,
	code: '0001/SO/IMS/XI/26',
	quotationCode: '0001/QT/IMS/XI/26',
	status: 'confirmed',
	title: 'Swing gate lobi',
	customerId: 'cust-1',
	customerSnapshot: { name: 'PT Contoh' },
	grandTotal: 11_100_000_000,
	orderDate: '2026-11-06',
	createdAt: new Date(),
} as unknown as TOrderSelect;

function fakeRepository(): IProjectRepository {
	const live = (id: string) => rows.find((row) => row.id === id && !row.deletedAt) ?? null;
	return {
		async paginate(request) {
			const data = rows.filter(
				(row) =>
					(!request.involvedUserId || row.picUserId === request.involvedUserId) &&
					(!request.customerId || row.customerId === request.customerId),
			);
			return { meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: data.length, totalPages: 1 }, data };
		},
		async stats(request) {
			// Same visibility rule as `paginate`: PIC or a live task. Overdue =
			// active project whose target date has passed.
			const involved = (id: string, userId: string) =>
				rows.find((row) => row.id === id)?.picUserId === userId ||
				tasks.some((task) => task.projectId === id && task.assigneeUserId === userId && !task.deletedAt);
			const visible = rows.filter(
				(row) => !row.deletedAt && (!request.involvedUserId || involved(row.id, request.involvedUserId)),
			);
			const active = visible.filter((row) => row.status === 'active');
			return {
				active: active.length,
				closed: visible.filter((row) => row.status === 'closed').length,
				cancelled: visible.filter((row) => row.status === 'cancelled').length,
				overdue: active.filter((row) => row.targetEndDate !== null && row.targetEndDate < request.today).length,
				byStage: PROJECT_STAGES.map((stage) => ({ stage, count: active.filter((row) => row.stage === stage).length })),
			};
		},
		findById: async (id) => live(id),
		listByCustomer: async (customerId) => rows.filter((row) => row.customerId === customerId && !row.deletedAt && row.status !== 'cancelled'),
		isInvolved: async (projectId, userId) =>
			live(projectId)?.picUserId === userId || tasks.some((task) => task.projectId === projectId && task.assigneeUserId === userId && !task.deletedAt),
		findLiveBySalesOrder: async (orderId) => rows.find((row) => row.orderId === orderId && row.status !== 'cancelled') ?? null,
		salesOrdersWithProject: async (ids) =>
			new Set(rows.flatMap((row) => (row.orderId !== null && ids.includes(row.orderId) && row.status !== 'cancelled' ? [row.orderId] : []))),
		async create(data, defaults) {
			const project = { kind: 'with_installation', ...data, id: crypto.randomUUID(), stage: 'preparation', status: 'active', deletedAt: null } as TProjectSelect;
			rows.push(project);
			defaults.forEach((task, position) =>
				tasks.push({ ...task, id: crypto.randomUUID(), projectId: project.id, position, status: 'todo' } as TTaskSelect),
			);
			return project;
		},
		async update(id, data) {
			const project = live(id);
			if (!project || project.status !== 'active') return null;
			return Object.assign(project, data);
		},
		async addContractValue(id, delta) {
			const project = live(id);
			if (!project) return null;
			return Object.assign(project, { contractValue: Math.max(project.contractValue + delta, 0) });
		},
		findByIds: async (ids) => rows.filter((row) => ids.includes(row.id) && !row.deletedAt),
		hasWork: async (projectId) =>
			evidence.some((file) => file.projectId === projectId && !file.deletedAt) ||
			costs.some((cost) => cost.projectId === projectId) ||
			tasks.some((task) => task.projectId === projectId && !task.deletedAt && (task.status !== 'todo' || !!task.assigneeUserId || !!task.dueDate)),
		async transition(id, data) {
			const project = live(id);
			if (!project || project.status !== 'active') return null;
			return Object.assign(project, data);
		},
		listTasks: async (projectId) => tasks.filter((task) => task.projectId === projectId && !task.deletedAt),
		findTask: async (projectId, taskId) => tasks.find((task) => task.id === taskId && task.projectId === projectId && !task.deletedAt) ?? null,
		tasksDoneBy: async () => [],
		hasActiveTask: async () => false,
		hasTaskInProject: async () => false,
		activeTaskProjects: async () => [],
		openTasksDueOn: async (dueDate) =>
			tasks
				.filter((task) => task.dueDate === dueDate && task.assigneeUserId && !task.deletedAt && task.status !== 'done')
				.flatMap((task) => {
					const project = live(task.projectId);
					return project && project.status === 'active'
						? [{ id: task.id, title: task.title, dueDate, assigneeUserId: task.assigneeUserId!, projectId: project.id, projectCode: project.code }]
						: [];
				}),
		async addTask(projectId, actor, data) {
			const task = { ...data, id: crypto.randomUUID(), projectId, position: tasks.length, status: 'todo', createdBy: actor } as TTaskSelect;
			tasks.push(task);
			return task;
		},
		async updateTask(taskId, data) {
			return Object.assign(tasks.find((task) => task.id === taskId)!, data);
		},
		async setTaskStatus(taskId, status, actor) {
			return Object.assign(tasks.find((task) => task.id === taskId)!, { status, doneBy: status === 'done' ? actor : null });
		},
		async removeTask(taskId, actor) {
			return Object.assign(tasks.find((task) => task.id === taskId)!, { deletedAt: new Date(), deletedBy: actor });
		},
		listEvidence: async (projectId) => evidence.filter((file) => file.projectId === projectId && !file.deletedAt),
		findEvidence: async (projectId, id) => evidence.find((file) => file.id === id && file.projectId === projectId && !file.deletedAt) ?? null,
		async addEvidence(data) {
			const file = { ...data, id: crypto.randomUUID() } as TEvidenceSelect;
			evidence.push(file);
			return file;
		},
		async removeEvidence(id, actor) {
			return Object.assign(evidence.find((file) => file.id === id)!, { deletedAt: new Date(), deletedBy: actor });
		},
		listCosts: async (projectId) => costs.filter((cost) => cost.projectId === projectId),
		costTotal: async (projectId) =>
			costs.filter((cost) => cost.projectId === projectId && !cost.voidedAt).reduce((sum, cost) => sum + cost.amount, 0),
		async addCost(data) {
			const cost = { ...data, id: crypto.randomUUID(), voidedAt: null } as TCostSelect;
			costs.push(cost);
			return cost;
		},
		async voidCost(projectId, costId, actor, reason) {
			const cost = costs.find((row) => row.id === costId && row.projectId === projectId && !row.voidedAt);
			return cost ? Object.assign(cost, { voidedAt: new Date(), voidedBy: actor, voidReason: reason }) : null;
		},
		async setCostJournal(costId: string, journalEntryId: string) {
			const cost = costs.find((row) => row.id === costId);
			if (cost) cost.journalEntryId = journalEntryId;
		},
		async voidLaborCostsByJournal(journalEntryId: string, actor: string, reason: string) {
			const hits = costs.filter((row) => row.journalEntryId === journalEntryId && row.category === 'labor' && !row.voidedAt);
			for (const cost of hits) Object.assign(cost, { voidedAt: new Date(), voidedBy: actor, voidReason: reason });
			return hits.length;
		},
	};
}

beforeEach(() => {
	rows = [];
	tasks = [];
	evidence = [];
	costs = [];
	stored = [];
	journals = [];
	reversals = [];
	roles = { pm: 'project_manager', tech: 'technician', sales: 'sales' };
	employeeWorkers = [];
	notified = [];
	leads = {};
	projectOrders = [];
	orderInvoices = [];
	ticketsOnProject = new Set();
	const grants: Record<string, string[]> = { project_manager: ['project:update', 'task:update'], technician: ['task:update'], sales: [] };
	const organizations = {
		getMemberRole: async (_org: string, userId: string) => roles[userId] ?? null,
		listMembers: async () =>
			({
				meta: { page: 1, limit: 100, total: 3, totalPages: 1 },
				data: Object.entries(roles).map(([userId, role]) => ({ userId, role, user: { name: `User ${userId}` } })),
			}) as never,
	};
	const permissions = {
		hasPermission: async (_org: string, names: string[], request: Record<string, string[] | undefined>) =>
			Object.entries(request).every(([resource, actions]) =>
				(actions ?? []).every((action) => names.some((name) => grants[name]?.includes(`${resource}:${action}`))),
			),
	};
	let numbers = 0;
	exported = new ExportedProjectService(
		fakeRepository(),
		{ findById: async (id: string) => (leads[id] ?? null) as never },
		{ next: async () => `000${++numbers}/PRJ/IMS/XI/26` },
		organizations,
		permissions as never,
		{ hasProjectTickets: async (projectId: string) => ticketsOnProject.has(projectId) },
	);
	service = new ProjectService(
		fakeRepository(),
		{
			shippedMaterials: async () => [{ id: 'dn-1', code: '0001/SJ/IMS/XI/26', shippedAt: new Date(), value: 2_000_000_000 }],
		},
		organizations,
		permissions as never,
		{ getUser: async (id: string) => ({ id, name: `User ${id}` }) as never },
		{ next: async () => '0001/PRJ/IMS/XI/26' },
		{
			async put(key: string) {
				stored.push(key);
			},
			presignGet: (key: string) => `https://files/${key}`,
		},
		{ run: <T,>(work: (tx: never) => Promise<T>) => work({} as never) } as never,
		{
			postBusinessEvent: async (_tx: unknown, input: { lines: Array<Record<string, unknown>> }) => {
				journals.push(input.lines);
				return { entry: { id: `je-${journals.length}` } } as never;
			},
			reverse: async (_tx: unknown, _org: string, entryId: string) => {
				reversals.push(entryId);
				return {} as never;
			},
		} as never,
		undefined,
		undefined,
		{
			activeWorkers: async () => employeeWorkers,
			findEmployeeById: async (id) => (id === EMP_BUDI ? ({ id, organizationId: 'org-1', employmentStatus: 'active' } as never) : null),
			names: async (ids) => new Map(ids.filter((id) => id === EMP_BUDI).map((id) => [id, { code: 'EMP-00007', name: 'Budi Teknisi' }])),
		},
		{
			notify: async (input) => {
				notified.push(input);
			},
		},
		undefined,
		{ projectOrders: async () => projectOrders as never },
		{ invoicesOfOrders: async () => orderInvoices as never },
		{ getNameMap: async (ids: string[]) => new Map(ids.map((id) => [id, `Gudang ${id}`])) },
		{ findById: async (id: string) => (leads[id] ?? null) as never },
	);
});

/** B-48: the one live employee the HR contract double knows. */
const EMP_BUDI = '0196f5a0-0000-7000-8000-0000000000b4';

/** The order of the fixtures, as Sale hands it to the project contract. */
const forOrder = (overrides: Partial<TOrderForProject> = {}): TOrderForProject => ({
	id: SO,
	code: order.code,
	quotationCode: order.quotationCode,
	leadId: null,
	customerId: order.customerId,
	companyId: null,
	customerName: order.customerSnapshot.name,
	title: order.title,
	grandTotal: order.grandTotal,
	projectKind: 'with_installation',
	...overrides,
});

/** BE-3-6: the order creates the project; the manager then sets PIC, site and dates. */
const createProject = async (overrides: Partial<TOrderForProject> = {}) => {
	const project = await exported.createForOrder(forOrder(overrides), { userId: 'pm', organizationId: 'org' });
	return service.update(pm, project.id, {
		picUserId: 'pm',
		siteName: 'Lobi',
		targetStartDate: '2026-11-10',
		targetEndDate: '2099-12-31',
		stage: 'preparation',
		notes: null,
	});
};
const upload = (kind: 'testing' | 'training' | 'bast', bytes: Uint8Array<ArrayBuffer> = PNG) =>
	service.addEvidence(pm, rows[0]!.id, { file: new File([bytes], `${kind}.png`, { type: 'image/png' }), kind });

describe('B-35 project task notifications', () => {
	test('assigning a task notifies the assignee; an edit without a new assignee or a self-assignment does not', async () => {
		const project = await createProject();
		const task = await service.addTask(pm, project.id, { title: 'Pasang reader', stage: 'installation', assigneeUserId: 'tech', dueDate: '2026-12-05' });
		expect(notified).toEqual([
			expect.objectContaining({
				userIds: ['tech'],
				templateCode: 'project.task_assigned',
				variables: { title: 'Pasang reader', projectCode: project.code, dueDate: '2026-12-05' },
				sourceId: task.id,
			}),
		]);

		// Same assignee, new title and date: silent.
		await service.updateTask(pm, project.id, task.id, { title: 'Pasang reader lobi', stage: 'installation', assigneeUserId: 'tech', dueDate: '2026-12-06' });
		expect(notified).toHaveLength(1);
		// Unassigned, then the PM assigns it to themselves: still silent.
		await service.updateTask(pm, project.id, task.id, { title: 'Pasang reader lobi', stage: 'installation', assigneeUserId: null, dueDate: null });
		await service.updateTask(pm, project.id, task.id, { title: 'Pasang reader lobi', stage: 'installation', assigneeUserId: 'pm', dueDate: null });
		expect(notified).toHaveLength(1);
		// Handed to the technician again: notified, with "-" for no due date.
		await service.updateTask(pm, project.id, task.id, { title: 'Pasang reader lobi', stage: 'installation', assigneeUserId: 'tech', dueDate: null });
		expect(notified).toHaveLength(2);
		expect(notified[1]).toMatchObject({ userIds: ['tech'], variables: { dueDate: '-' } });
	});

	test('the morning reminder covers open, assigned tasks due tomorrow in active projects only', async () => {
		const project = await createProject();
		const due = await service.addTask(pm, project.id, { title: 'Testing pintu', stage: 'testing', assigneeUserId: 'tech', dueDate: '2026-12-02' });
		const done = await service.addTask(pm, project.id, { title: 'Sudah', stage: 'testing', assigneeUserId: 'tech', dueDate: '2026-12-02' });
		await service.setTaskStatus(pm, project.id, done.id, 'done');
		await service.addTask(pm, project.id, { title: 'Lusa', stage: 'testing', assigneeUserId: 'tech', dueDate: '2026-12-03' });
		await service.addTask(pm, project.id, { title: 'Tanpa petugas', stage: 'testing', assigneeUserId: null, dueDate: '2026-12-02' });
		notified = [];

		expect(await service.remindDueTasks('2026-12-01')).toEqual({ reminded: 1 });
		expect(notified).toEqual([
			expect.objectContaining({
				userIds: ['tech'],
				templateCode: 'project.task_due',
				variables: { title: 'Testing pintu', projectCode: project.code, dueDate: '2026-12-02' },
				sourceId: `${due.id}:2026-12-02`,
			}),
		]);
		// Month end rolls over.
		expect(await service.remindDueTasks('2026-11-30')).toEqual({ reminded: 0 });
	});
});

describe('projects', () => {
	test('B-40: the list filters by customer, and the involvement rule still applies', async () => {
		const project = await createProject();
		expect((await service.list(pm, { page: 1, limit: 20, sort: 'createdAt', order: 'desc', customerId: project.customerId! })).data.map((row) => row.id)).toEqual([project.id]);
		expect((await service.list(pm, { page: 1, limit: 20, sort: 'createdAt', order: 'desc', customerId: '0190a1b2-0000-7000-8000-0000000000ff' })).data).toEqual([]);
		// A technician who is not involved sees none of this customer's projects.
		expect((await service.list(tech, { page: 1, limit: 20, sort: 'createdAt', order: 'desc', customerId: project.customerId! })).data).toEqual([]);
	});


	test('created with its order: snapshot, number, kind and the default checklist', async () => {
		const project = await createProject();
		expect(project).toMatchObject({
			code: '0001/PRJ/IMS/XI/26',
			orderId: SO,
			orderCode: order.code,
			customerName: 'PT Contoh',
			contractValue: 11_100_000_000,
			kind: 'with_installation',
			stage: 'preparation',
		});
		expect(tasks.map((task) => task.stage)).toEqual(['preparation', 'delivery', 'installation', 'testing', 'training', 'handover']);
	});

	test('the PIC must manage projects; assignees must work tasks', async () => {
		const project = await createProject();
		await expect(
			service.update(pm, project.id, { picUserId: 'sales', siteName: null, targetStartDate: null, targetEndDate: null, stage: 'preparation', notes: null }),
		).rejects.toBeInstanceOf(ProjectStaffError);
		await expect(service.addTask(pm, project.id, { title: 'X', stage: 'testing', assigneeUserId: 'sales', dueDate: null })).rejects.toBeInstanceOf(ProjectStaffError);
		const staff = await service.staff(pm);
		expect(staff.pics.map((person) => person.userId)).toEqual(['pm']);
		expect(staff.workers.map((person) => person.userId).sort()).toEqual(['pm', 'tech']);
	});

	test('B-45 (KL-9): any active employee with a login can take a task, labelled; the field start time is kept', async () => {
		const project = await createProject();
		employeeWorkers = [
			{ userId: 'bilal', employeeId: 'e-bilal', name: 'Bilal', placement: 'office', employmentType: 'permanent' },
			{ userId: 'fajar', employeeId: 'e-fajar', name: 'Fajar', placement: 'field', employmentType: 'freelance' },
			{ userId: 'tech', employeeId: 'e-tech', name: 'Tech', placement: 'field', employmentType: 'permanent' },
		];
		const staff = await service.staff(pm);
		expect(staff.workers.map((worker) => [worker.userId, worker.placement, worker.employmentType])).toEqual([
			['bilal', 'office', 'permanent'],
			['fajar', 'field', 'freelance'],
			['pm', null, null],
			['tech', 'field', 'permanent'],
		]);
		const task = await service.addTask(pm, project.id, { title: 'Pasang reader', stage: 'installation', assigneeUserId: 'bilal', dueDate: '2026-11-12', fieldStartTime: '08:30' });
		expect(task).toMatchObject({ assigneeUserId: 'bilal', fieldStartTime: '08:30' });
		// Neither task:update nor an active employee: refused.
		await expect(service.addTask(pm, project.id, { title: 'X', stage: 'testing', assigneeUserId: 'sales', dueDate: null })).rejects.toBeInstanceOf(ProjectStaffError);
	});

	test('visibility: a technician sees a project only once a task is assigned; only the assignee moves it', async () => {
		const project = await createProject();
		await expect(service.get(tech, project.id)).rejects.toBeInstanceOf(ProjectNotFoundError);
		const testing = tasks.find((task) => task.stage === 'testing')!;
		await service.updateTask(pm, project.id, testing.id, { title: testing.title, stage: 'testing', assigneeUserId: 'tech', dueDate: null });
		const seen = await service.get(tech, project.id);
		expect(seen.costs).toBeNull();
		await service.setTaskStatus(tech, project.id, testing.id, 'done');
		expect(testing).toMatchObject({ status: 'done', doneBy: 'tech' });
		const other = tasks.find((task) => task.stage === 'training')!;
		await expect(service.setTaskStatus(tech, project.id, other.id, 'done')).rejects.toBeInstanceOf(ProjectForbiddenError);
	});

	test('dashboard stats count only what the caller may see, and only active projects are overdue', async () => {
		const project = await createProject();
		// Nobody is involved yet: a manager sees it, a technician does not.
		const manager = await service.stats(pm);
		expect(manager).toMatchObject({ active: 1, closed: 0, cancelled: 0, overdue: 0 });
		expect(manager.byStage).toHaveLength(7);
		expect(manager.byStage.find((row) => row.stage === 'preparation')).toEqual({ stage: 'preparation', count: 1 });
		expect((await service.stats(tech)).active).toBe(0);

		// Assigning a task makes it visible to that technician, and only then.
		const testing = tasks.find((task) => task.stage === 'testing')!;
		await service.updateTask(pm, project.id, testing.id, { title: testing.title, stage: 'testing', assigneeUserId: 'tech', dueDate: null });
		expect((await service.stats(tech)).active).toBe(1);

		// Overdue needs an active project whose target date has passed.
		const overdue = (await service.stats(pm)).overdue;
		await service.update(pm, project.id, {
			picUserId: 'pm',
			siteName: null,
			targetStartDate: null,
			targetEndDate: '2000-01-01',
			stage: 'preparation',
			notes: null,
		});
		expect((await service.stats(pm)).overdue).toBe(overdue + 1);
		await service.close(pm, project.id).catch(() => undefined);
	});

	test('files are checked by content; closing needs testing, training and BAST evidence', async () => {		const project = await createProject();
		await expect(upload('testing', new Uint8Array(new TextEncoder().encode('not an image')))).rejects.toBeInstanceOf(ProjectFileError);
		await upload('testing');
		await upload('training');
		await expect(service.close(pm, project.id)).rejects.toBeInstanceOf(ProjectEvidenceMissingError);
		await upload('bast');
		expect(stored).toHaveLength(3);
		expect((await service.get(pm, project.id)).canClose).toBe(true);
		const closed = await service.close(pm, project.id);
		expect(closed).toMatchObject({ status: 'closed', stage: 'warranty' });
		await expect(upload('testing')).rejects.toBeInstanceOf(ProjectNotActiveError);
	});

	test('costs: direct entries plus shipped materials against the contract value; voiding', async () => {
		const project = await createProject();
		await service.addCost(pm, project.id, { category: 'transport', costDate: '2026-11-12', amount: 75_000_000, description: 'Bensin + tol', paymentSource: 'employee_claim' });
		const bad = await service.addCost(pm, project.id, { category: 'other', costDate: '2026-11-12', amount: 10_000, description: 'Salah', paymentSource: 'petty_cash' });
		await service.voidCost(pm, project.id, bad.id, 'salah input');
		const detail = await service.get(pm, project.id);
		expect(detail.costs).toMatchObject({ directTotal: 75_000_000, materialTotal: 2_000_000_000, total: 2_075_000_000, contractValue: 11_100_000_000 });
	});

	test('B-48: meal and travel ticket categories, transport detail, totals per category and per person', async () => {
		const project = await createProject();
		await service.addCost(pm, project.id, { category: 'meal', employeeId: EMP_BUDI, costDate: '2026-11-12', amount: 150_000_00, description: 'Makan 3 hari', paymentSource: 'employee_claim' });
		await service.addCost(pm, project.id, { category: 'travel_ticket', employeeId: EMP_BUDI, costDate: '2026-11-12', amount: 900_000_00, description: 'Tiket KA', paymentSource: 'employee_claim' });
		const toll = await service.addCost(pm, project.id, { category: 'transport', transportKind: 'toll', costDate: '2026-11-12', amount: 50_000_00, description: 'Tol', paymentSource: 'petty_cash' });
		expect(toll).toMatchObject({ transportKind: 'toll', employeeId: null });
		// A transport detail on another category is dropped; an unknown person is refused.
		const meal = await service.addCost(pm, project.id, { category: 'meal', transportKind: 'fuel', costDate: '2026-11-12', amount: 10_000, description: 'x', paymentSource: 'petty_cash' });
		expect(meal.transportKind).toBeNull();
		await service.voidCost(pm, project.id, meal.id, 'salah');
		await expect(
			service.addCost(pm, project.id, { category: 'meal', employeeId: '0196f5a0-0000-7000-8000-00000000dead', costDate: '2026-11-12', amount: 1, description: 'x', paymentSource: 'petty_cash' }),
		).rejects.toMatchObject({ key: 'projects.costEmployee' });
		const costs = (await service.get(pm, project.id)).costs!;
		expect(costs.byCategory).toEqual([
			{ category: 'travel_ticket', total: 900_000_00 },
			{ category: 'meal', total: 150_000_00 },
			{ category: 'transport', total: 50_000_00 },
		]);
		expect(costs.byPerson).toEqual([
			{ employee: { id: EMP_BUDI, code: 'EMP-00007', name: 'Budi Teknisi' }, total: 1_050_000_00 },
			{ employee: null, total: 50_000_00 },
		]);
		expect(costs.entries.find((entry) => entry.category === 'meal' && !entry.voidedAt)?.employee?.name).toBe('Budi Teknisi');
	});

	test('the cost body takes a transport detail only on a transport cost (B-48)', () => {
		const base = { costDate: '2026-11-12', amount: '1000', description: 'Tol' };
		expect(costBodySchema.safeParse({ ...base, category: 'transport', transportKind: 'toll' }).success).toBe(true);
		expect(costBodySchema.safeParse({ ...base, category: 'meal', transportKind: 'toll' }).success).toBe(false);
		expect(costBodySchema.parse({ ...base, category: 'meal', transportKind: '', employeeId: '' })).toMatchObject({ transportKind: undefined, employeeId: undefined });
	});

	test('costs post Dr project COGS by category / Cr the payment source; voiding reverses (ERP-0141)', async () => {
		const project = await createProject();
		await service.addCost(pm, project.id, { category: 'transport', costDate: '2026-11-12', amount: 75_000, description: 'Tol', paymentSource: 'employee_claim' });
		const cash = await service.addCost(pm, project.id, { category: 'material', costDate: '2026-11-12', amount: 20_000, description: 'Kabel', paymentSource: 'petty_cash' });
		expect(journals[0]).toEqual([
			{ role: 'project_cogs', discriminatorType: 'cost_category', discriminatorValue: 'transport', debit: 75_000, credit: 0, projectId: project.id },
			{ role: 'claim_payable', debit: 0, credit: 75_000 },
		]);
		expect(journals[1][1]).toEqual({ role: 'cash_payment', discriminatorType: 'payment_method', discriminatorValue: 'cash', debit: 0, credit: 20_000 });
		expect(cash.journalEntryId).toBe('je-2');
		await service.voidCost(pm, project.id, cash.id, 'dobel');
		expect(reversals).toEqual(['je-2']);
	});

	test('M09-18: a freelance wage is a labor cost of the project; it is voided with the wage, never from the project', async () => {
		const project = await createProject();
		const lookup = new ProjectLookupService(fakeRepository());
		await lookup.recordLaborCosts(
			[{ projectId: project.id, employeeId: EMP_BUDI, costDate: '2026-11-30', amount: 1_000_000_00, description: 'Upah lepas', journalEntryId: 'je-wage', actorUserId: 'bella' }],
			{},
		);
		const detail = await service.get(pm, project.id);
		expect(detail.costs).toMatchObject({ directTotal: 1_000_000_00 });
		expect(detail.costs!.byCategory).toEqual([{ category: 'labor', total: 1_000_000_00 }]);
		// Nothing is posted by the project: the wage's accrual journal is HR's.
		expect(journals).toEqual([]);
		const labor = costs.find((cost) => cost.category === 'labor')!;
		expect(labor).toMatchObject({ journalEntryId: 'je-wage', paymentSource: 'bank', employeeId: EMP_BUDI });
		await expect(service.voidCost(pm, project.id, labor.id, 'x')).rejects.toBeInstanceOf(ProjectCostLaborError);
		expect(await lookup.voidLaborCosts('je-wage', 'bella', 'Salah periode', {})).toBe(1);
		expect((await service.get(pm, project.id)).costs).toMatchObject({ directTotal: 0 });
		// The cost form cannot pick the labor category.
		expect(costBodySchema.safeParse({ costDate: '2026-11-12', amount: '1000', description: 'Upah', category: 'labor' }).success).toBe(false);
	});

	test('ERP-0254: projectMargin is the contract value minus the non-voided costs, with the status', async () => {
		const project = await createProject();
		Object.assign(project, { contractValue: 10_000_000_00 });
		const lookup = new ProjectLookupService(fakeRepository());
		await lookup.recordLaborCosts(
			[
				{ projectId: project.id, employeeId: EMP_BUDI, costDate: '2026-11-30', amount: 3_000_000_00, description: 'Upah', journalEntryId: 'je-a', actorUserId: 'bella' },
				{ projectId: project.id, employeeId: EMP_BUDI, costDate: '2026-11-30', amount: 1_000_000_00, description: 'Upah', journalEntryId: 'je-b', actorUserId: 'bella' },
			],
			{},
		);
		await lookup.voidLaborCosts('je-b', 'bella', 'Salah', {});
		expect(await lookup.projectMargin(project.id)).toEqual({
			projectId: project.id,
			code: project.code,
			title: project.title,
			status: 'active',
			contractValue: 10_000_000_00,
			projectCost: 3_000_000_00,
			margin: 7_000_000_00,
		});
		// Costs above the contract value: a negative margin (the investor share is then 0).
		await lookup.recordLaborCosts(
			[{ projectId: project.id, employeeId: EMP_BUDI, costDate: '2026-11-30', amount: 8_000_000_00, description: 'Upah', journalEntryId: 'je-c', actorUserId: 'bella' }],
			{},
		);
		expect(await lookup.projectMargin(project.id)).toMatchObject({ projectCost: 11_000_000_00, margin: -1_000_000_00 });
		expect(await lookup.projectMargin('0190a1b2-0000-7000-8000-00000000ffff')).toBeNull();
	});

	test('M09-19: travel costs from an approved settlement or claim are per person, carry the finance journal and are not voidable here', async () => {
		const project = await createProject();
		const lookup = new ProjectLookupService(fakeRepository());
		await lookup.recordTravelCosts(
			[
				{
					projectId: project.id,
					category: 'accommodation',
					transportKind: 'toll',
					employeeId: EMP_BUDI,
					costDate: '2026-11-30',
					amount: 500_000_00,
					description: 'Hotel Bandung',
					receipt: { storageKey: 'finance/settlements/a/n.jpg', fileName: 'n.jpg', contentType: 'image/jpeg' },
					paymentSource: 'employee_advance',
					sourceType: 'expense_settlement',
					reference: 'PJK/2026/0001',
					journalEntryId: 'je-set',
					actorUserId: 'aqim',
				},
			],
			{},
		);
		expect(journals).toEqual([]);
		const detail = await service.get(pm, project.id);
		expect(detail.costs!.byCategory).toEqual([{ category: 'accommodation', total: 500_000_00 }]);
		const travel = costs.find((cost) => cost.category === 'accommodation')!;
		// A transport detail is only kept on a transport cost.
		expect(travel).toMatchObject({
			transportKind: null,
			employeeId: EMP_BUDI,
			paymentSource: 'employee_advance',
			sourceType: 'expense_settlement',
			journalEntryId: 'je-set',
			receiptStorageKey: 'finance/settlements/a/n.jpg',
			reference: 'PJK/2026/0001',
		});
		await expect(service.voidCost(pm, project.id, travel.id, 'x')).rejects.toBeInstanceOf(ProjectCostFinanceSourceError);
		expect(reversals).toEqual([]);
	});

	test('cancelling frees the deal for a new project', async () => {
		const project = await createProject();
		await service.cancel(pm, project.id, 'pelanggan menunda');
		expect((await createProject()).id).not.toBe(project.id);
	});
});

describe('BE-3-6 one project per sales order (ERP-0328)', () => {
	const CUSTOMER_B = '0190a1b2-0000-7000-8000-0000000000cb';
	const summaryOrder = (id: string, total: number, date: string) => ({
		order: { id, code: `SO-${id}`, status: 'confirmed', orderDate: date, grandTotal: total, createdAt: new Date() },
		quotation: { id: `q-${id}`, code: `SPH-${id}`, revision: 0, status: 'won' },
		deliveryNotes: [{ id: `dn-${id}`, code: `SJ-${id}`, deliveryDate: date, warehouseId: 'wh-1', status: 'shipped' }],
		returns: [],
	});

	test('the first PIC is the lead owner when they may lead projects, else none', async () => {
		leads = {
			'lead-pm': { id: 'lead-pm', ownerUserId: 'pm', reference: null, status: 'converted' },
			'lead-sales': { id: 'lead-sales', ownerUserId: 'sales', reference: null, status: 'converted' },
		};
		const led = await exported.createForOrder(forOrder({ leadId: 'lead-pm' }), { userId: 'sales', organizationId: 'org' });
		expect(led.picUserId).toBe('pm');
		const other = await exported.createForOrder(forOrder({ id: 'so-2', leadId: 'lead-sales' }), { userId: 'sales', organizationId: 'org' });
		expect(other.picUserId).toBeNull();
		const none = await exported.createForOrder(forOrder({ id: 'so-3' }), { userId: 'sales', organizationId: 'org' });
		expect(none.picUserId).toBeNull();
		// Exactly one project per created order.
		expect(rows.filter((row) => row.orderId === SO)).toHaveLength(1);
	});

	test('a project without installation: its stages, checklist and a BAST-only close that needs a PIC', async () => {
		const project = await exported.createForOrder(forOrder({ projectKind: 'without_installation' }), { userId: 'pm', organizationId: 'org' });
		expect(project.kind).toBe('without_installation');
		expect(tasks.map((task) => task.stage)).toEqual(['preparation', 'delivery', 'handover']);
		const detail = await service.get(pm, project.id);
		expect(detail.stages).toEqual(['preparation', 'delivery', 'handover', 'warranty']);
		expect(detail.requiredEvidence).toEqual(['bast']);
		const header = { picUserId: null, siteName: null, targetStartDate: null, targetEndDate: null, notes: null };
		for (const stage of ['installation', 'testing', 'training'] as const) {
			await expect(service.update(pm, project.id, { ...header, stage })).rejects.toBeInstanceOf(ProjectStageNotForKindError);
		}
		await expect(service.addTask(pm, project.id, { title: 'Uji', stage: 'testing', assigneeUserId: null, dueDate: null })).rejects.toBeInstanceOf(
			ProjectStageNotForKindError,
		);
		await service.update(pm, project.id, { ...header, stage: 'delivery' });
		await upload('bast');
		// No PIC yet: closing is refused, and the detail says it cannot close.
		expect((await service.get(pm, project.id)).canClose).toBe(false);
		await expect(service.close(pm, project.id)).rejects.toBeInstanceOf(ProjectPicRequiredError);
		await service.update(pm, project.id, { ...header, picUserId: 'pm', stage: 'handover' });
		expect((await service.get(pm, project.id)).canClose).toBe(true);
		expect(await service.close(pm, project.id)).toMatchObject({ status: 'closed', stage: 'warranty' });
	});

	test('an installation project still needs function test, training and BAST', async () => {
		const project = await createProject();
		await upload('bast');
		await expect(service.close(pm, project.id)).rejects.toBeInstanceOf(ProjectEvidenceMissingError);
	});

	test('kind change: to with_installation any time; back only without installation work, at preparation, delivery or handover', async () => {
		const goods = await exported.createForOrder(forOrder({ projectKind: 'without_installation' }), { userId: 'pm', organizationId: 'org' });
		const header = { picUserId: 'pm', siteName: null, targetStartDate: null, targetEndDate: null, notes: null };
		await service.update(pm, goods.id, { ...header, stage: 'handover' });
		expect(await service.update(pm, goods.id, { ...header, stage: 'handover', kind: 'with_installation' })).toMatchObject({ kind: 'with_installation' });
		// Back while at handover with no installation evidence: allowed.
		expect(await service.update(pm, goods.id, { ...header, stage: 'handover', kind: 'without_installation' })).toMatchObject({ kind: 'without_installation' });

		const install = await createProject();
		await service.update(pm, install.id, { ...header, stage: 'installation' });
		await expect(service.update(pm, install.id, { ...header, stage: 'installation', kind: 'without_installation' })).rejects.toBeInstanceOf(
			ProjectStageNotForKindError,
		);
		await service.update(pm, install.id, { ...header, stage: 'delivery' });
		rows = rows.filter((row) => row.id === install.id);
		await upload('testing');
		await expect(service.update(pm, install.id, { ...header, stage: 'delivery', kind: 'without_installation' })).rejects.toBeInstanceOf(
			ProjectKindChangeBlockedError,
		);
	});

	test('a renewal or add-on joins a live project of the same customer; another customer or a cancelled project is refused', async () => {
		const project = await createProject();
		expect(await exported.assertProjectOfCustomer(project.id, order.customerId)).toMatchObject({ id: project.id, code: project.code });
		await expect(exported.assertProjectOfCustomer(project.id, CUSTOMER_B)).rejects.toBeInstanceOf(ProjectNotJoinableError);
		await expect(exported.assertProjectOfCustomer(crypto.randomUUID(), order.customerId)).rejects.toBeInstanceOf(ProjectNotJoinableError);
		const joined = await exported.attachOrder(project.id, { grandTotal: 1_000_000_000 });
		expect(joined.contractValue).toBe(12_100_000_000);
		// Joining creates no project.
		expect(rows).toHaveLength(1);
		await service.cancel(pm, project.id, 'batal');
		await expect(exported.assertProjectOfCustomer(project.id, order.customerId)).rejects.toBeInstanceOf(ProjectNotJoinableError);
		await expect(exported.attachOrder(project.id, { grandTotal: 1 })).rejects.toBeInstanceOf(ProjectNotJoinableError);
	});

	test('order cancel: the creating order cancels its empty project; work, a ticket or other orders block it; a joining order lowers the value', async () => {
		const project = await exported.createForOrder(forOrder(), { userId: 'pm', organizationId: 'org' });
		const creating = { id: SO, code: order.code, grandTotal: order.grandTotal, projectId: project.id };
		const actor = { actorUserId: 'sales', hasOtherOrders: false };

		// A joining order only lowers the contract value.
		await exported.attachOrder(project.id, { grandTotal: 500 });
		expect(await exported.releaseOrder({ id: 'so-renewal', code: 'SO-R', grandTotal: 500, projectId: project.id }, actor, 'x')).toEqual({
			outcome: 'lowered',
			projectId: project.id,
		});
		expect(rows[0]!.contractValue).toBe(order.grandTotal);

		// Other live orders on the project.
		expect((await exported.releaseOrder(creating, { ...actor, hasOtherOrders: true }, 'x')).outcome).toBe('blocked');
		// A ticket on the project.
		ticketsOnProject.add(project.id);
		expect((await exported.releaseOrder(creating, actor, 'x')).outcome).toBe('blocked');
		ticketsOnProject.clear();
		// A started task.
		const task = tasks.find((row) => row.projectId === project.id)!;
		task.status = 'in_progress';
		expect((await exported.releaseOrder(creating, actor, 'x')).outcome).toBe('blocked');
		task.status = 'todo';
		// Past preparation.
		rows[0]!.stage = 'delivery';
		expect((await exported.releaseOrder(creating, actor, 'x')).outcome).toBe('blocked');
		rows[0]!.stage = 'preparation';
		expect(rows[0]!.status).toBe('active');

		// Empty: cancelled with the order.
		expect(await exported.releaseOrder(creating, actor, 'pelanggan batal')).toEqual({ outcome: 'cancelled', projectId: project.id });
		expect(rows[0]).toMatchObject({ status: 'cancelled', cancelledBy: 'sales' });
		// Nothing left to release.
		expect(await exported.releaseOrder(creating, actor, 'x')).toEqual({ outcome: 'none' });
	});

	test('the sales summary lists every order, invoices and deliveries; money only with invoice:read', async () => {
		leads = { 'lead-1': { id: 'lead-1', ownerUserId: null, reference: 'WEB-1', status: 'converted' } };
		const project = await createProject({ leadId: 'lead-1' });
		projectOrders = [summaryOrder(SO, 11_100_000_000, '2026-11-06'), summaryOrder('so-r', 1_000_000_000, '2027-11-06')];
		orderInvoices = [
			{
				invoice: { id: 'inv-1', orderId: SO, code: 'INV-1', termKind: 'down_payment', issueDate: '2026-11-07', dueDate: '2026-11-21', grandTotal: 5_000_000_000, paidTotal: 5_000_000_000, outstandingTotal: 0, status: 'paid' },
				receipts: [
					{ id: 'rc-1', invoiceId: 'inv-1', code: 'RC-1', receivedDate: '2026-11-08', amount: 5_000_000_000, status: 'posted' },
					{ id: 'rc-2', invoiceId: 'inv-1', code: 'RC-2', receivedDate: '2026-11-09', amount: 1, status: 'reversed' },
				],
			},
			{
				invoice: { id: 'inv-2', orderId: SO, code: 'INV-2', termKind: 'settlement', issueDate: '2026-12-01', dueDate: '2026-12-15', grandTotal: 6_100_000_000, paidTotal: 0, outstandingTotal: 6_100_000_000, status: 'issued' },
				receipts: [],
			},
			{
				invoice: { id: 'inv-3', orderId: SO, code: 'INV-3', termKind: null, issueDate: null, dueDate: null, grandTotal: 9, paidTotal: 0, outstandingTotal: 9, status: 'void' },
				receipts: [],
			},
		];
		const full = await service.salesSummary(pm, project.id, true);
		expect(full.lead).toEqual({ id: 'lead-1', reference: 'WEB-1', status: 'converted' });
		expect(full.orders.map((row) => [row.order.code, row.isCreatingOrder, row.order.total])).toEqual([
			[`SO-${SO}`, true, 11_100_000_000],
			['SO-so-r', false, 1_000_000_000],
		]);
		expect(full.invoices).toHaveLength(3);
		expect(full.downPayments.map((row) => row.number)).toEqual(['INV-1']);
		expect(full.receipts.map((row) => row.number)).toEqual(['RC-1']);
		expect(full.deliveryNotes.map((row) => [row.number, row.warehouseName])).toEqual([
			[`SJ-${SO}`, 'Gudang wh-1'],
			['SJ-so-r', 'Gudang wh-1'],
		]);
		expect(full.totals).toEqual({ contractValue: 11_100_000_000, invoiced: 11_100_000_000, paid: 5_000_000_000, outstanding: 6_100_000_000 });

		const hidden = await service.salesSummary(pm, project.id, false);
		expect(hidden.totals).toBeNull();
		expect(hidden.orders.every((row) => row.order.total === null)).toBe(true);
		expect(hidden.invoices.every((row) => row.total === null && row.paid === null && row.outstanding === null)).toBe(true);
		expect(hidden.receipts.every((row) => row.amount === null)).toBe(true);
		// The summary follows project visibility.
		await expect(service.salesSummary(tech, project.id, true)).rejects.toBeInstanceOf(ProjectNotFoundError);
	});
});
