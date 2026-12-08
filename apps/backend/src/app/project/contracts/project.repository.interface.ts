import type { TTx } from '@drizzle/types';
import type {
	ProjectStage,
	TCostInsert,
	TCostSelect,
	TEvidenceInsert,
	TEvidenceSelect,
	TProjectInsert,
	TProjectSelect,
} from '@drizzle/schemas/project.schema';
import type { TPaginationResult } from '@ims-erp/common';
import type { TProjectListQuery } from './project.contract';

export type TProjectCreateData = Omit<
	TProjectInsert,
	'id' | 'stage' | 'status' | 'closedBy' | 'closedAt' | 'cancelledBy' | 'cancelledAt' | 'cancelReason' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

export type TProjectHeaderData = Pick<
	TProjectInsert,
	'picUserId' | 'targetStartDate' | 'targetEndDate' | 'stage' | 'notes' | 'kind' | 'attendanceRadiusMeters' | 'installationStartedAt' | 'installationFinishedAt'
>;

export type TProjectTransition =
	| { status: 'closed'; stage: 'warranty'; closedBy: string; closedAt: Date }
	| { status: 'cancelled'; cancelledBy: string; cancelledAt: Date; cancelReason: string };

/**
 * The caller's involvement: projects this user leads (`pic_user_id`) or the
 * projects their employee holds a live task in (read from the task module by
 * the service, ADR-0035).
 */
export type TProjectInvolvement = { userId: string; projectIds: string[] };

export type TProjectPaginationRequest = TProjectListQuery & {
	/** Only projects the caller is involved in. */
	involved?: TProjectInvolvement;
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
	 * pass `involved` and only projects the caller is involved in are counted.
	 */
	stats(request: { involved?: TProjectInvolvement; today: string }): Promise<TProjectStats>;
	findById(id: string): Promise<TProjectSelect | null>;
	/** A customer's live, not cancelled projects, newest first (portal, ERP-0022). */
	listByCustomer(customerId: string): Promise<TProjectSelect[]>;
	/** ADR-0035: ids of the live projects this user leads (task visibility). */
	idsLedBy(userId: string): Promise<string[]>;
	findLiveBySalesOrder(orderId: string): Promise<TProjectSelect | null>;
	/** Which of these orders already have a live project. */
	salesOrdersWithProject(salesOrderIds: string[]): Promise<Set<string>>;
	/**
	 * Inserts the project; `tx` joins the caller's transaction (number
	 * allocation, P7-5) and `onCreated` runs inside the same transaction (the
	 * default checklist through the task module, ADR-0035).
	 */
	create(data: TProjectCreateData, tx?: TTx, onCreated?: (project: TProjectSelect, tx: TTx) => Promise<unknown>): Promise<TProjectSelect>;
	update(id: string, data: TProjectHeaderData, tx?: TTx): Promise<TProjectSelect | null>;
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
	 * BAST, a warranty, a cost, a site visit or a licence contract of its
	 * creating order (worked tasks are asked from the task module).
	 */
	hasWork(projectId: string, orderId: string | null, tx?: TTx): Promise<boolean>;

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
