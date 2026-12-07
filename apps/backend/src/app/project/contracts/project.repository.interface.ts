import type { TTx } from '@drizzle/types';
import type {
	ProjectStage,
	TaskStatus,
	TCostInsert,
	TCostSelect,
	TEvidenceInsert,
	TEvidenceSelect,
	TProjectInsert,
	TProjectSelect,
	TTaskSelect,
} from '@drizzle/schemas/project.schema';
import type { TPaginationResult } from '@ims-erp/common';
import type { TProjectListQuery } from './project.contract';

export type TProjectCreateData = Omit<
	TProjectInsert,
	'id' | 'stage' | 'status' | 'closedBy' | 'closedAt' | 'cancelledBy' | 'cancelledAt' | 'cancelReason' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

/** B-35: one task row for the due reminder. */
export type TTaskDueRow = {
	id: string;
	title: string;
	dueDate: string;
	assigneeUserId: string;
	projectId: string;
	projectCode: string;
};

export type TTaskData = {
	title: string;
	stage: ProjectStage;
	assigneeUserId: string | null;
	dueDate: string | null;
	/** B-45 (KL-9): optional field start time HH:MM. */
	fieldStartTime?: string | null;
};

export type TProjectHeaderData = Pick<
	TProjectInsert,
	'picUserId' | 'siteName' | 'targetStartDate' | 'targetEndDate' | 'stage' | 'notes' | 'kind'
>;

export type TProjectTransition =
	| { status: 'closed'; stage: 'warranty'; closedBy: string; closedAt: Date }
	| { status: 'cancelled'; cancelledBy: string; cancelledAt: Date; cancelReason: string };

export type TProjectPaginationRequest = TProjectListQuery & {
	/** Only projects this user leads or has a live task in. */
	involvedUserId?: string;
};

/**
 * Counts for the M01 dashboard.
 *
 * @remarks
 * `overdue` means an **active** project whose `target_end_date` is before
 * `today` (Jakarta business date). `byStage` counts active projects only, so
 * closed/cancelled projects never inflate a stage bar.
 */
export type TProjectStats = {
	active: number;
	closed: number;
	cancelled: number;
	overdue: number;
	byStage: Array<{ stage: ProjectStage; count: number }>;
};

/**
 * Persistence port for `projects.*` (live rows only). There are no foreign
 * keys inside the module (module-ownership §9): every child query is scoped
 * by its `project_id`, and status changes are guarded on `status = 'active'`
 * inside the update (`null` = the project was no longer active).
 */
export interface IProjectRepository {
	paginate(request: TProjectPaginationRequest): Promise<TPaginationResult<TProjectSelect>>;
	/**
	 * Dashboard counts over the same visibility rule as {@link paginate}:
	 * pass `involvedUserId` and only projects that user leads or has a live
	 * task in are counted.
	 */
	stats(request: { involvedUserId?: string; today: string }): Promise<TProjectStats>;
	findById(id: string): Promise<TProjectSelect | null>;
	/** A customer's live, not cancelled projects, newest first (portal, ERP-0022). */
	listByCustomer(customerId: string): Promise<TProjectSelect[]>;
	/** Whether the user leads the project or has a live task in it. */
	isInvolved(projectId: string, userId: string): Promise<boolean>;
	findLiveBySalesOrder(orderId: string): Promise<TProjectSelect | null>;
	/** Which of these orders already have a live project. */
	salesOrdersWithProject(salesOrderIds: string[]): Promise<Set<string>>;
	/** Inserts the project and its default tasks in one transaction. */
	/** `tx` joins the caller's transaction (number allocation, P7-5). */
	create(data: TProjectCreateData, tasks: TTaskData[], tx?: TTx): Promise<TProjectSelect>;
	/** B-44 (LK-4): project tasks each user marked done between two Jakarta dates. */
	tasksDoneBy(userIds: string[], from: string, to: string): Promise<{ userId: string; count: number }[]>;
	/**
	 * M09-7 (KL-10): whether the user has a live `todo`/`in_progress` task in
	 * a live `active` project (that project only, when `projectId` is given).
	 */
	hasActiveTask(userId: string, projectId?: string | null): Promise<boolean>;
	/**
	 * B-35: open (`todo`/`in_progress`) assigned tasks due on `dueDate` in a
	 * live `active` project, with the project code for the reminder text.
	 */
	openTasksDueOn(dueDate: string): Promise<TTaskDueRow[]>;
	/** M09-19: whether the user holds a live task (any status) in the live project. */
	hasTaskInProject(userId: string, projectId: string): Promise<boolean>;
	/** PK-10: active projects where the user holds an open task, by code. */
	activeTaskProjects(userId: string): Promise<Array<{ id: string; code: string; title: string }>>;
	update(id: string, data: TProjectHeaderData): Promise<TProjectSelect | null>;
	/** `tx` joins the caller's transaction (a creating order cancelled with its empty project, DB-3-6). */
	transition(id: string, data: TProjectTransition, tx?: TTx): Promise<TProjectSelect | null>;
	/**
	 * DB-3-6: adds `delta` (IDR minor units, may be negative) to the contract
	 * value of a live project, never below 0 (an order joins or leaves it).
	 */
	addContractValue(id: string, delta: number, tx?: TTx): Promise<TProjectSelect | null>;
	/** Live projects by id (sales document badges, DB-3-6). */
	findByIds(ids: string[]): Promise<TProjectSelect[]>;
	/**
	 * DB-3-6: whether work was recorded on the project: an evidence file, a
	 * task that was started, done, assigned or dated, a BAST, a warranty, a
	 * cost, a site visit or a licence contract of its creating order.
	 */
	hasWork(projectId: string, orderId: string | null, tx?: TTx): Promise<boolean>;

	listTasks(projectId: string): Promise<TTaskSelect[]>;
	findTask(projectId: string, taskId: string): Promise<TTaskSelect | null>;
	addTask(projectId: string, actorUserId: string, data: TTaskData): Promise<TTaskSelect>;
	updateTask(taskId: string, data: TTaskData): Promise<TTaskSelect | null>;
	setTaskStatus(taskId: string, status: TaskStatus, actorUserId: string): Promise<TTaskSelect | null>;
	removeTask(taskId: string, actorUserId: string): Promise<TTaskSelect | null>;

	listEvidence(projectId: string): Promise<TEvidenceSelect[]>;
	findEvidence(projectId: string, evidenceId: string): Promise<TEvidenceSelect | null>;
	addEvidence(data: Omit<TEvidenceInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'deletedBy'>): Promise<TEvidenceSelect>;
	removeEvidence(evidenceId: string, actorUserId: string): Promise<TEvidenceSelect | null>;

	listCosts(projectId: string): Promise<TCostSelect[]>;
	/** ERP-0254: Σ amount of the project's live, non-voided costs (IDR minor units). */
	costTotal(projectId: string): Promise<number>;
	addCost(
		data: Omit<TCostInsert, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'voidedBy' | 'voidedAt' | 'voidReason'>,
		tx?: unknown,
	): Promise<TCostSelect>;
	/** Voids a valid cost of the project; `null` when missing or already voided. */
	voidCost(projectId: string, costId: string, actorUserId: string, reason: string, tx?: unknown): Promise<TCostSelect | null>;
	/** Stamps the journal a cost posted (ERP-0141). */
	setCostJournal(costId: string, journalEntryId: string, tx?: unknown): Promise<void>;
	/** M09-18: voids the live labor costs of a freelance wage (found by its accrual journal). */
	voidLaborCostsByJournal(journalEntryId: string, actorUserId: string, reason: string, tx?: unknown): Promise<number>;
}
