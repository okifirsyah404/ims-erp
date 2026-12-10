/**
 * Task module (ADR-0035, BE-7-1): the rules moved from the HR and project
 * task code, unchanged. Employee tasks need an active employee; project tasks
 * a visible, active project, a stage of its kind and (B-45) an assignee
 * employee with a login. Editing and deleting a project task needs
 * `task:assign`; a status move needs it unless the caller is the assignee.
 * The portal (`/tasks/me`) lets the project PIC write and the assignee move
 * their own task. Assignees are notified (B-35) and reminded the day before.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import { PROJECT_KIND_STAGES } from '@drizzle/schemas/project.schema';
import type { TTaskSelect } from '@drizzle/schemas/task.schema';
import type { TMyTaskActor, TTaskContext } from '../../src/app/task/contracts/task.contract';
import { taskCreateSchema, taskUpdateSchema } from '../../src/app/task/contracts/task.contract';
import type { ITaskRepository } from '../../src/app/task/contracts/task.repository.interface';
import {
	TaskAssigneeError,
	TaskForbiddenError,
	TaskNotFoundError,
	TaskProjectFieldsError,
	TaskProjectNotActiveError,
	TaskProjectNotFoundError,
	TaskStageNotForKindError,
} from '../../src/app/task/errors/task.errors';
import { ExportedTaskService } from '../../src/app/task/services/exported-task.service';
import { TaskService } from '../../src/app/task/services/task.service';

const PRJ = '0190a1b2-0000-7000-8000-0000000000a1';
const PRJ_NO_INSTALL = '0190a1b2-0000-7000-8000-0000000000b2';
/** Employees: `e-tech` and `e-pm` have logins, `e-office` has none, `e-gone` is terminated. */
const EMP = {
	tech: '0190a1b2-0000-7000-8000-0000000000e1',
	pm: '0190a1b2-0000-7000-8000-0000000000e2',
	office: '0190a1b2-0000-7000-8000-0000000000e3',
	gone: '0190a1b2-0000-7000-8000-0000000000e4',
};
const employees: Record<string, { id: string; organizationId: string; employmentStatus: string; userId: string | null }> = {
	[EMP.tech]: { id: EMP.tech, organizationId: 'org', employmentStatus: 'active', userId: 'tech' },
	[EMP.pm]: { id: EMP.pm, organizationId: 'org', employmentStatus: 'active', userId: 'pm' },
	[EMP.office]: { id: EMP.office, organizationId: 'org', employmentStatus: 'active', userId: null },
	[EMP.gone]: { id: EMP.gone, organizationId: 'org', employmentStatus: 'terminated', userId: 'gone' },
};

const manager: TTaskContext = { organizationId: 'org', actorUserId: 'pm', canViewAllProjects: true, canAssign: true };
const tech: TTaskContext = { organizationId: 'org', actorUserId: 'tech', canViewAllProjects: false, canAssign: false };
const hr: TTaskContext = { organizationId: 'org', actorUserId: 'hr', canViewAllProjects: false, canAssign: false };

let tasks: TTaskSelect[];
let projects: Record<string, { id: string; code: string; title: string; status: 'active' | 'closed' | 'cancelled'; kind: 'with_installation' | 'without_installation'; picUserId: string | null }>;
let notified: Array<{ userIds: string[]; templateCode: string; variables?: Record<string, string>; sourceId?: string }>;
let service: TaskService;
let facade: ExportedTaskService;

function fakeRepository(): ITaskRepository {
	const live = (task: TTaskSelect) => !task.deletedAt;
	const open = (task: TTaskSelect) => task.status === 'todo' || task.status === 'in_progress';
	return {
		async paginate(request) {
			const data = tasks.filter(
				(task) =>
					live(task) &&
					(request.visibleProjectIds === null || !task.projectId || request.visibleProjectIds.includes(task.projectId)) &&
					(!request.projectId || task.projectId === request.projectId) &&
					(request.hasProject === undefined || !!task.projectId === request.hasProject) &&
					(!request.assigneeEmployeeId || task.assigneeEmployeeId === request.assigneeEmployeeId) &&
					(!request.status || task.status === request.status),
			);
			return { meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: data.length, totalPages: 1 }, data };
		},
		findById: async (id) => tasks.find((task) => task.id === id && live(task)) ?? null,
		async create(data) {
			const position = data.projectId ? tasks.filter((task) => task.projectId === data.projectId).length : null;
			const task = { description: null, dueDate: null, doneBy: null, doneAt: null, deletedAt: null, deletedBy: null, ...data, id: crypto.randomUUID(), position } as TTaskSelect;
			tasks.push(task);
			return task;
		},
		async update(id, data) {
			const task = tasks.find((row) => row.id === id && live(row));
			return task ? Object.assign(task, data) : null;
		},
		async setStatus(id, status, actor) {
			const task = tasks.find((row) => row.id === id && live(row));
			return task ? Object.assign(task, { status, doneBy: status === 'done' ? actor : null, doneAt: status === 'done' ? new Date() : null }) : null;
		},
		async softDelete(id, actor) {
			const task = tasks.find((row) => row.id === id && live(row));
			return task ? Object.assign(task, { deletedAt: new Date(), deletedBy: actor }) : null;
		},
		async insertStageTasks(projectId, rows) {
			rows.forEach((row, position) => tasks.push({ ...row, id: crypto.randomUUID(), projectId, position, status: 'todo', assigneeEmployeeId: null, dueDate: null, deletedAt: null } as TTaskSelect));
			return rows.length;
		},
		listByProject: async (projectId) => tasks.filter((task) => task.projectId === projectId && live(task)),
		progressOf: async () => [],
		hasActiveTask: async (employeeId, projectId) =>
			tasks.some((task) => live(task) && open(task) && task.assigneeEmployeeId === employeeId && (projectId ? task.projectId === projectId : !!task.projectId)),
		hasTaskInProject: async (employeeId, projectId) => tasks.some((task) => live(task) && task.assigneeEmployeeId === employeeId && task.projectId === projectId),
		doneCount: async () => [],
		activeTaskProjectIds: async (employeeId) => [...new Set(tasks.filter((task) => live(task) && open(task) && task.assigneeEmployeeId === employeeId && task.projectId).map((task) => task.projectId!))],
		taskProjectIds: async (employeeId) => [...new Set(tasks.filter((task) => live(task) && task.assigneeEmployeeId === employeeId && task.projectId).map((task) => task.projectId!))],
		fieldStartTime: async () => null,
		hasWorkedTask: async () => false,
		openDueOn: async (dueDate) =>
			tasks.flatMap((task) =>
				live(task) && open(task) && task.dueDate === dueDate && task.assigneeEmployeeId
					? [{ id: task.id, title: task.title, dueDate, projectId: task.projectId, assigneeEmployeeId: task.assigneeEmployeeId }]
					: [],
			),
	};
}

beforeEach(() => {
	tasks = [];
	notified = [];
	projects = {
		[PRJ]: { id: PRJ, code: 'PRJ-1', title: 'Swing gate', status: 'active', kind: 'with_installation', picUserId: 'pic' },
		[PRJ_NO_INSTALL]: { id: PRJ_NO_INSTALL, code: 'PRJ-2', title: 'Kirim saja', status: 'active', kind: 'without_installation', picUserId: 'pic' },
	};
	const repository = fakeRepository();
	facade = new ExportedTaskService(repository);
	service = new TaskService(
		repository,
		{
			taskProject: async (id: string) => {
				const project = projects[id];
				return project ? { ...project, stages: PROJECT_KIND_STAGES[project.kind] } : null;
			},
			projectIdsLedBy: async (userId: string) => Object.values(projects).filter((project) => project.picUserId === userId).map((project) => project.id),
			badges: async (ids: (string | null | undefined)[]) =>
				new Map(ids.flatMap((id) => (id && projects[id] ? [[id, { id, code: projects[id]!.code, stage: 'preparation', kind: projects[id]!.kind }] as const] : []))),
		},
		{
			findEmployeeById: async (id: string) => employees[id] ?? null,
			findEmployeeByUserId: async (userId: string) => Object.values(employees).find((employee) => employee.userId === userId) ?? null,
			names: async (ids: string[]) => new Map(ids.filter((id) => employees[id]).map((id) => [id, { code: `EMP-${id.slice(-2)}`, name: `Person ${id.slice(-2)}` }])),
		},
		{ notify: async (input) => void notified.push(input) },
	);
});

const projectTask = (overrides: Record<string, unknown> = {}) =>
	taskCreateSchema.parse({ projectId: PRJ, title: 'Pasang reader', stage: 'installation', assigneeEmployeeId: EMP.tech, dueDate: '2026-12-05', ...overrides });
const employeeTask = (overrides: Record<string, unknown> = {}) =>
	taskCreateSchema.parse({ title: 'Rekap absensi', assigneeEmployeeId: EMP.office, ...overrides });

describe('employee tasks (was HR tasks)', () => {
	test('need an active assignee and refuse project fields; the assignee login is notified', async () => {
		await expect(service.createTask(hr, employeeTask({ assigneeEmployeeId: null }))).rejects.toMatchObject({ key: 'task.assignee.required' });
		await expect(service.createTask(hr, employeeTask({ assigneeEmployeeId: EMP.gone }))).rejects.toBeInstanceOf(TaskAssigneeError);
		await expect(service.createTask(hr, employeeTask({ stage: 'testing' }))).rejects.toBeInstanceOf(TaskProjectFieldsError);
		// No login needed for an employee task (and so nobody to notify).
		const task = await service.createTask(hr, employeeTask());
		expect(task).toMatchObject({ projectId: null, status: 'todo', position: null, stage: null, project: null, assignee: { id: EMP.office } });
		expect(notified).toHaveLength(0);
		await service.createTask(hr, employeeTask({ assigneeEmployeeId: EMP.tech, title: 'Siapkan kartu' }));
		expect(notified).toEqual([expect.objectContaining({ userIds: ['tech'], templateCode: 'hr.task_assigned' })]);
	});

	test('done stamps who and when, any other status clears it; a task is soft deleted once', async () => {
		const task = await service.createTask(hr, employeeTask());
		expect(await service.setTaskStatus(hr, task.id, 'done')).toMatchObject({ status: 'done', doneBy: 'hr' });
		expect((await service.setTaskStatus(hr, task.id, 'cancelled')).doneAt).toBeNull();
		expect(await service.removeTask(hr, task.id)).toEqual({ removed: true });
		await expect(service.removeTask(hr, task.id)).rejects.toBeInstanceOf(TaskNotFoundError);
	});
});

describe('project tasks (was /projects/:id/tasks)', () => {
	test('the project must be visible and active; the stage must be of its kind; the assignee needs a login', async () => {
		await expect(service.createTask(tech, projectTask())).rejects.toBeInstanceOf(TaskProjectNotFoundError);
		await expect(service.createTask(manager, projectTask({ projectId: PRJ_NO_INSTALL, stage: 'testing' }))).rejects.toBeInstanceOf(TaskStageNotForKindError);
		await expect(service.createTask(manager, projectTask({ stage: null }))).rejects.toMatchObject({ key: 'task.stageRequired' });
		await expect(service.createTask(manager, projectTask({ assigneeEmployeeId: EMP.office }))).rejects.toMatchObject({ key: 'task.assignee.noLogin' });
		projects[PRJ]!.status = 'closed';
		await expect(service.createTask(manager, projectTask())).rejects.toBeInstanceOf(TaskProjectNotActiveError);
		projects[PRJ]!.status = 'active';
		const task = await service.createTask(manager, projectTask({ fieldStartTime: '08:30' }));
		expect(task).toMatchObject({ projectId: PRJ, position: 0, fieldStartTime: '08:30', project: { id: PRJ, code: 'PRJ-1' } });
	});

	test('B-35: assigning notifies the assignee; an edit without a new assignee or a self-assignment does not', async () => {
		const task = await service.createTask(manager, projectTask());
		expect(notified).toEqual([
			expect.objectContaining({
				userIds: ['tech'],
				templateCode: 'project.task_assigned',
				variables: { title: 'Pasang reader', projectCode: 'PRJ-1', dueDate: '2026-12-05' },
				sourceId: task.id,
			}),
		]);
		const edit = (overrides: Record<string, unknown>) =>
			service.updateTask(manager, task.id, taskUpdateSchema.parse({ title: 'Pasang reader lobi', stage: 'installation', assigneeEmployeeId: EMP.tech, ...overrides }));
		await edit({ dueDate: '2026-12-06' });
		await edit({ assigneeEmployeeId: null });
		await edit({ assigneeEmployeeId: EMP.pm });
		expect(notified).toHaveLength(1);
		await service.assignTask(manager, task.id, EMP.tech);
		expect(notified).toHaveLength(2);
		expect(notified[1]).toMatchObject({ userIds: ['tech'], variables: { dueDate: '-' } });
	});

	test('visibility follows the project; only the assignee or task:assign moves a task; edits need task:assign', async () => {
		const mine = await service.createTask(manager, projectTask());
		const other = await service.createTask(manager, projectTask({ assigneeEmployeeId: EMP.pm, title: 'Lain' }));
		const own = await service.createTask(hr, employeeTask());
		// The technician sees the project through their task, and every employee task.
		expect((await service.list(tech, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data.map((row) => row.id).sort()).toEqual(
			[mine.id, other.id, own.id].sort(),
		);
		// HR, not involved in the project, sees employee tasks only.
		expect((await service.list(hr, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data.map((row) => row.id)).toEqual([own.id]);
		await expect(service.get(hr, mine.id)).rejects.toBeInstanceOf(TaskNotFoundError);

		expect(await service.setTaskStatus(tech, mine.id, 'done')).toMatchObject({ status: 'done', doneBy: 'tech' });
		await expect(service.setTaskStatus(tech, other.id, 'done')).rejects.toBeInstanceOf(TaskForbiddenError);
		await expect(service.updateTask(tech, mine.id, taskUpdateSchema.parse({ title: 'X', stage: 'installation' }))).rejects.toBeInstanceOf(TaskForbiddenError);
		await expect(service.removeTask(tech, mine.id)).rejects.toBeInstanceOf(TaskForbiddenError);
		expect(await service.removeTask(manager, other.id)).toEqual({ removed: true });
	});

	test('the morning reminder: open, assigned tasks due tomorrow, project tasks of active projects only', async () => {
		const due = await service.createTask(manager, projectTask({ title: 'Testing pintu', stage: 'testing', dueDate: '2026-12-02' }));
		const done = await service.createTask(manager, projectTask({ title: 'Sudah', stage: 'testing', dueDate: '2026-12-02' }));
		await service.setTaskStatus(manager, done.id, 'done');
		await service.createTask(manager, projectTask({ title: 'Lusa', dueDate: '2026-12-03' }));
		await service.createTask(manager, projectTask({ title: 'Tanpa petugas', assigneeEmployeeId: null, dueDate: '2026-12-02' }));
		const mine = await service.createTask(hr, employeeTask({ assigneeEmployeeId: EMP.pm, dueDate: '2026-12-02' }));
		await service.createTask(hr, employeeTask({ dueDate: '2026-12-02' }));
		notified = [];

		expect(await service.remindDueTasks('2026-12-01')).toEqual({ reminded: 2 });
		expect(notified).toEqual([
			expect.objectContaining({ userIds: ['tech'], templateCode: 'project.task_due', variables: { title: 'Testing pintu', projectCode: 'PRJ-1', dueDate: '2026-12-02' }, sourceId: `${due.id}:2026-12-02` }),
			expect.objectContaining({ userIds: ['pm'], templateCode: 'task.due', sourceId: `${mine.id}:2026-12-02` }),
		]);
		projects[PRJ]!.status = 'closed';
		expect(await service.remindDueTasks('2026-12-01')).toEqual({ reminded: 1 });
		expect(await service.remindDueTasks('2026-11-30')).toEqual({ reminded: 0 });
	});
});

describe('employee portal (/tasks/me)', () => {
	const picActor: TMyTaskActor = { organizationId: 'org', userId: 'pic', employeeId: EMP.pm };
	const techActor: TMyTaskActor = { organizationId: 'org', userId: 'tech', employeeId: EMP.tech };

	test('only the project PIC adds, edits and removes; the assignee moves their own task', async () => {
		await expect(service.myCreate(techActor, { ...projectTask(), projectId: PRJ })).rejects.toBeInstanceOf(TaskProjectNotFoundError);
		const task = await service.myCreate(picActor, { ...projectTask(), projectId: PRJ });
		await expect(service.myCreate(techActor, { ...projectTask(), projectId: PRJ })).rejects.toBeInstanceOf(TaskForbiddenError);
		await expect(service.myRemove(techActor, task.id)).rejects.toBeInstanceOf(TaskForbiddenError);
		expect(await service.mySetStatus(techActor, task.id, 'in_progress')).toMatchObject({ status: 'in_progress' });
		const otherTask = await service.myCreate(picActor, { ...projectTask(), projectId: PRJ, assigneeEmployeeId: EMP.pm });
		await expect(service.mySetStatus(techActor, otherTask.id, 'done')).rejects.toBeInstanceOf(TaskNotFoundError);
		expect((await service.myList(techActor, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data.map((row) => row.id)).toEqual([task.id]);
		expect(await service.myRemove(picActor, otherTask.id)).toEqual({ removed: true });
	});

	test('an employee task of someone else answers 404', async () => {
		const task = await service.createTask(hr, employeeTask());
		await expect(service.mySetStatus(techActor, task.id, 'done')).rejects.toBeInstanceOf(TaskNotFoundError);
	});
});

describe('ExportedTaskService', () => {
	test('stage seeding per kind, active task projects and the project checks other modules ask', async () => {
		expect(await facade.seedStageTasks(PRJ_NO_INSTALL, 'without_installation')).toBe(3);
		expect((await facade.listByProject(PRJ_NO_INSTALL)).map((task) => task.stage)).toEqual(['preparation', 'delivery', 'handover']);
		await service.createTask(manager, projectTask());
		expect(await facade.activeTaskProjects(EMP.tech)).toEqual([PRJ]);
		expect(await facade.hasActiveTask(EMP.tech)).toBe(true);
		expect(await facade.hasActiveTask(EMP.tech, PRJ_NO_INSTALL)).toBe(false);
		expect(await facade.hasTaskInProject(EMP.tech, PRJ)).toBe(true);
	});
});
