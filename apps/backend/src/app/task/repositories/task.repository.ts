import { DRIZZLE_TOKEN } from '@di/provider';
import { OPEN_TASK_STATUSES, type TaskStatus, type TTaskInsert, tasks } from '@drizzle/schemas/task.schema';
import type { TTx } from '@drizzle/types';
import { and, asc, count, desc, eq, gt, ilike, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import { paginationResult } from '@utils/pagination.util';
import { orderByColumns } from '@utils/sort-order.util';
import type { ITaskRepository, TStageTaskRow, TTaskPaginationRequest } from '../contracts/task.repository.interface';

const jakartaStart = (date: string) => new Date(`${date}T00:00:00+07:00`);
const jakartaEnd = (date: string) => new Date(`${date}T23:59:59.999+07:00`);

/** Drizzle implementation of {@link ITaskRepository} over `task.tasks`. */
@injectable()
export class TaskRepository implements ITaskRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private dueFilter(due: TTaskPaginationRequest['due'], today: string): SQL | undefined {
		switch (due) {
			case 'overdue':
				return and(lt(tasks.dueDate, today), notInArray(tasks.status, ['done', 'cancelled']));
			case 'today':
				return eq(tasks.dueDate, today);
			case 'upcoming':
				return gt(tasks.dueDate, today);
			case 'none':
				return isNull(tasks.dueDate);
			default:
				return undefined;
		}
	}

	async paginate(request: TTaskPaginationRequest) {
		const { page, limit, projectId, hasProject, assigneeEmployeeId, status, due, search, sort, order, today, visibleProjectIds } = request;
		const where = and(
			isNull(tasks.deletedAt),
			visibleProjectIds === null
				? undefined
				: visibleProjectIds.length > 0
					? or(isNull(tasks.projectId), inArray(tasks.projectId, visibleProjectIds))
					: isNull(tasks.projectId),
			projectId ? eq(tasks.projectId, projectId) : undefined,
			hasProject === true ? isNotNull(tasks.projectId) : hasProject === false ? isNull(tasks.projectId) : undefined,
			assigneeEmployeeId ? eq(tasks.assigneeEmployeeId, assigneeEmployeeId) : undefined,
			status ? eq(tasks.status, status) : undefined,
			this.dueFilter(due, today),
			search ? ilike(tasks.title, `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`) : undefined,
		);
		const [{ value: total }] = await this.database.select({ value: count() }).from(tasks).where(where);
		const data = await this.database
			.select()
			.from(tasks)
			.where(where)
			// The default keeps the documented order (open tasks first, nearest due
			// date first); an explicit sort uses the whitelist.
			.orderBy(
				...(sort === 'createdAt' && order === 'desc'
					? [
							sql`CASE WHEN ${tasks.status} IN ('todo', 'in_progress') THEN 0 ELSE 1 END`,
							sql`${tasks.dueDate} asc nulls last`,
							desc(tasks.createdAt),
							desc(tasks.id),
						]
					: orderByColumns(
							{ title: tasks.title, status: tasks.status, dueDate: tasks.dueDate, createdAt: tasks.createdAt },
							tasks.id,
							sort,
							order,
						)),
			)
			.limit(limit)
			.offset((page - 1) * limit);
		return paginationResult({ page, limit }, Number(total), data);
	}

	async findById(id: string) {
		const [row] = await this.database
			.select()
			.from(tasks)
			.where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async create(data: Omit<TTaskInsert, 'id' | 'position' | 'createdAt' | 'updatedAt'>) {
		let position: number | null = null;
		if (data.projectId) {
			const [{ next }] = await this.database
				.select({ next: sql<number>`coalesce(max(${tasks.position}) + 1, 0)` })
				.from(tasks)
				.where(eq(tasks.projectId, data.projectId));
			position = Number(next);
		}
		const now = new Date();
		const [row] = await this.database
			.insert(tasks)
			.values({ ...data, position, createdAt: now, updatedAt: now })
			.returning();
		return row;
	}

	async update(id: string, data: Partial<Pick<TTaskInsert, 'assigneeEmployeeId' | 'title' | 'description' | 'dueDate' | 'stage' | 'fieldStartTime'>>) {
		const [row] = await this.database
			.update(tasks)
			.set({ ...data, updatedAt: new Date() })
			.where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
			.returning();
		return row ?? null;
	}

	async setStatus(id: string, status: TaskStatus, actorUserId: string) {
		const done = status === 'done';
		const [row] = await this.database
			.update(tasks)
			.set({ status, doneBy: done ? actorUserId : null, doneAt: done ? new Date() : null, updatedAt: new Date() })
			.where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
			.returning();
		return row ?? null;
	}

	async softDelete(id: string, actorUserId: string) {
		const now = new Date();
		const [row] = await this.database
			.update(tasks)
			.set({ deletedAt: now, deletedBy: actorUserId, updatedAt: now })
			.where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
			.returning();
		return row ?? null;
	}

	// Facade reads -------------------------------------------------------------

	async insertStageTasks(projectId: string, rows: TStageTaskRow[], tx?: TTx, createdBy: string | null = null) {
		if (rows.length === 0) return 0;
		const db = tx ?? this.database;
		const now = new Date();
		const written = await db
			.insert(tasks)
			.values(rows.map((row, position) => ({ ...row, projectId, position, status: 'todo' as const, createdBy, createdAt: now, updatedAt: now })))
			.returning({ id: tasks.id });
		return written.length;
	}

	listByProject(projectId: string) {
		return this.database
			.select()
			.from(tasks)
			.where(and(eq(tasks.projectId, projectId), isNull(tasks.deletedAt)))
			.orderBy(asc(tasks.position), asc(tasks.id));
	}

	async progressOf(projectIds: string[]) {
		if (projectIds.length === 0) return [];
		const rows = await this.database
			.select({
				projectId: tasks.projectId,
				done: sql<number>`count(*) filter (where ${tasks.status} = 'done')`,
				total: count(),
			})
			.from(tasks)
			.where(and(inArray(tasks.projectId, projectIds), isNull(tasks.deletedAt), ne(tasks.status, 'cancelled')))
			.groupBy(tasks.projectId);
		return rows.flatMap((row) => (row.projectId ? [{ projectId: row.projectId, done: Number(row.done), total: Number(row.total) }] : []));
	}

	async hasActiveTask(employeeId: string, projectId?: string | null) {
		const [row] = await this.database
			.select({ id: tasks.id })
			.from(tasks)
			.where(
				and(
					eq(tasks.assigneeEmployeeId, employeeId),
					inArray(tasks.status, [...OPEN_TASK_STATUSES]),
					isNull(tasks.deletedAt),
					projectId ? eq(tasks.projectId, projectId) : isNotNull(tasks.projectId),
				),
			)
			.limit(1);
		return !!row;
	}

	async hasTaskInProject(employeeId: string, projectId: string) {
		const [row] = await this.database
			.select({ id: tasks.id })
			.from(tasks)
			.where(and(eq(tasks.assigneeEmployeeId, employeeId), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)))
			.limit(1);
		return !!row;
	}

	async doneCount(employeeIds: string[], from: string, to: string) {
		if (employeeIds.length === 0) return [];
		const rows = await this.database
			.select({
				employeeId: tasks.assigneeEmployeeId,
				employeeTasks: sql<number>`count(*) filter (where ${tasks.projectId} is null)`,
				projectTasks: sql<number>`count(*) filter (where ${tasks.projectId} is not null)`,
			})
			.from(tasks)
			.where(
				and(
					inArray(tasks.assigneeEmployeeId, employeeIds),
					eq(tasks.status, 'done'),
					sql`${tasks.doneAt} >= ${jakartaStart(from).getTime()}`,
					sql`${tasks.doneAt} <= ${jakartaEnd(to).getTime()}`,
					isNull(tasks.deletedAt),
				),
			)
			.groupBy(tasks.assigneeEmployeeId);
		return rows.flatMap((row) =>
			row.employeeId ? [{ employeeId: row.employeeId, employeeTasks: Number(row.employeeTasks), projectTasks: Number(row.projectTasks) }] : [],
		);
	}

	private async projectIdsOf(employeeId: string, statuses?: readonly TaskStatus[]) {
		const rows = await this.database
			.selectDistinct({ projectId: tasks.projectId })
			.from(tasks)
			.where(
				and(
					eq(tasks.assigneeEmployeeId, employeeId),
					isNotNull(tasks.projectId),
					isNull(tasks.deletedAt),
					statuses ? inArray(tasks.status, [...statuses]) : undefined,
				),
			);
		return rows.flatMap((row) => (row.projectId ? [row.projectId] : []));
	}

	activeTaskProjectIds(employeeId: string) {
		return this.projectIdsOf(employeeId, OPEN_TASK_STATUSES);
	}

	taskProjectIds(employeeId: string) {
		return this.projectIdsOf(employeeId);
	}

	async fieldStartTime(employeeId: string, projectId: string, date: string) {
		const [row] = await this.database
			.select({ time: tasks.fieldStartTime })
			.from(tasks)
			.where(
				and(
					eq(tasks.assigneeEmployeeId, employeeId),
					eq(tasks.projectId, projectId),
					eq(tasks.dueDate, date),
					isNotNull(tasks.fieldStartTime),
					isNull(tasks.deletedAt),
					ne(tasks.status, 'cancelled'),
				),
			)
			.orderBy(asc(tasks.fieldStartTime))
			.limit(1);
		return row?.time ?? null;
	}

	async hasWorkedTask(projectId: string, tx?: TTx) {
		const db = tx ?? this.database;
		// A default checklist task nobody touched is not work; one that was
		// started, done, assigned or dated is.
		const [row] = await db
			.select({ id: tasks.id })
			.from(tasks)
			.where(
				and(
					eq(tasks.projectId, projectId),
					isNull(tasks.deletedAt),
					or(ne(tasks.status, 'todo'), isNotNull(tasks.assigneeEmployeeId), isNotNull(tasks.dueDate)),
				),
			)
			.limit(1);
		return !!row;
	}

	async openDueOn(dueDate: string) {
		const rows = await this.database
			.select({
				id: tasks.id,
				title: tasks.title,
				dueDate: tasks.dueDate,
				projectId: tasks.projectId,
				assigneeEmployeeId: tasks.assigneeEmployeeId,
			})
			.from(tasks)
			.where(
				and(
					eq(tasks.dueDate, dueDate),
					inArray(tasks.status, [...OPEN_TASK_STATUSES]),
					isNull(tasks.deletedAt),
					isNotNull(tasks.assigneeEmployeeId),
				),
			)
			.orderBy(asc(tasks.projectId), asc(tasks.position), asc(tasks.id));
		return rows.flatMap((row) =>
			row.assigneeEmployeeId ? [{ ...row, dueDate: row.dueDate ?? dueDate, assigneeEmployeeId: row.assigneeEmployeeId }] : [],
		);
	}
}
