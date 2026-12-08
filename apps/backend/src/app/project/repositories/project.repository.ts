import type { TTx } from '@drizzle/types';
import { DRIZZLE_TOKEN } from '@di/provider';
import { likePattern } from '@drizzle/search';
import {
	PROJECT_STAGES,
	costs,
	evidence,
	handover,
	licenseContracts,
	projects,
	siteAttendances,
	warranties,
} from '@drizzle/schemas/project.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { orderByColumns } from '@utils/sort-order.util';
import { and, asc, count, desc, eq, ilike, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type {
	IProjectRepository,
	TProjectCreateData,
	TProjectHeaderData,
	TProjectPaginationRequest,
	TProjectStats,
	TProjectTransition,
	TProjectInvolvement,
} from '../contracts/project.repository.interface';

/** Drizzle implementation of {@link IProjectRepository}. */
@injectable()
export class ProjectRepository implements IProjectRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	private live(id: string) {
		return and(eq(projects.id, id), isNull(projects.deletedAt));
	}

	/** The user leads the project or their employee has a live task in it (ids from the task module). */
	private involved({ userId, projectIds }: TProjectInvolvement) {
		return projectIds.length > 0 ? or(eq(projects.picUserId, userId), inArray(projects.id, projectIds)) : eq(projects.picUserId, userId);
	}

	async paginate(request: TProjectPaginationRequest): Promise<TPaginationResult<(typeof projects.$inferSelect)>> {
		const { page, limit, search, status, stage, involved, customerId, kind, sort, order } = request;
		const where = and(
			isNull(projects.deletedAt),
			status ? eq(projects.status, status) : undefined,
			customerId ? eq(projects.customerId, customerId) : undefined,
			kind ? eq(projects.kind, kind) : undefined,
			stage ? eq(projects.stage, stage) : undefined,
			involved ? this.involved(involved) : undefined,
			search
				? or(
						ilike(projects.code, likePattern(search)),
						ilike(projects.title, likePattern(search)),
						ilike(projects.customerName, likePattern(search)),
						ilike(projects.orderCode, likePattern(search)),
					)
				: undefined,
		);
		const [{ value: total }] = await this.database.select({ value: count() }).from(projects).where(where);
		const data = await this.database
			.select()
			.from(projects)
			.where(where)
			.orderBy(
				...orderByColumns(
					{
						code: projects.code,
						status: projects.status,
						title: projects.title,
						targetStartDate: projects.targetStartDate,
						targetEndDate: projects.targetEndDate,
						stage: projects.stage,
						createdAt: projects.createdAt,
					},
					projects.id,
					sort,
					order,
				),
			)
			.limit(limit)
			.offset((page - 1) * limit);
		return paginationResult({ page, limit }, total, data);
	}

	async listByCustomer(customerId: string) {
		return this.database
			.select()
			.from(projects)
			.where(and(eq(projects.customerId, customerId), isNull(projects.deletedAt), ne(projects.status, 'cancelled')))
			.orderBy(desc(projects.createdAt), desc(projects.id))
			.limit(100);
	}

	async findById(id: string) {
		const [row] = await this.database.select().from(projects).where(this.live(id)).limit(1);
		return row ?? null;
	}

	async stats(request: { involved?: TProjectInvolvement; today: string }): Promise<TProjectStats> {
		const visible = and(
			isNull(projects.deletedAt),
			request.involved ? this.involved(request.involved) : undefined,
		);
		const [byStatus, byStage, [overdueRow]] = await Promise.all([
			this.database
				.select({ status: projects.status, value: count() })
				.from(projects)
				.where(visible)
				.groupBy(projects.status),
			this.database
				.select({ stage: projects.stage, value: count() })
				.from(projects)
				.where(and(visible, eq(projects.status, 'active')))
				.groupBy(projects.stage),
			this.database
				.select({ value: count() })
				.from(projects)
				.where(
					and(
						visible,
						eq(projects.status, 'active'),
						lt(projects.targetEndDate, request.today),
					),
				),
		]);
		const statusCount = (status: string) =>
			byStatus.find((row) => row.status === status)?.value ?? 0;
		const stageCount = (stage: string) =>
			byStage.find((row) => row.stage === stage)?.value ?? 0;
		return {
			active: statusCount('active'),
			closed: statusCount('closed'),
			cancelled: statusCount('cancelled'),
			overdue: overdueRow?.value ?? 0,
			// Zero-filled so the chart's stage axis never changes shape.
			byStage: PROJECT_STAGES.map((stage) => ({ stage, count: stageCount(stage) })),
		};
	}

	async idsLedBy(userId: string): Promise<string[]> {
		const rows = await this.database
			.select({ id: projects.id })
			.from(projects)
			.where(and(eq(projects.picUserId, userId), isNull(projects.deletedAt)));
		return rows.map((row) => row.id);
	}

	async findLiveBySalesOrder(orderId: string) {
		const [row] = await this.database
			.select()
			.from(projects)
			.where(and(eq(projects.orderId, orderId), isNull(projects.deletedAt), ne(projects.status, 'cancelled')))
			.limit(1);
		return row ?? null;
	}

	async salesOrdersWithProject(salesOrderIds: string[]): Promise<Set<string>> {
		if (salesOrderIds.length === 0) return new Set();
		const rows = await this.database
			.select({ id: projects.orderId })
			.from(projects)
			.where(and(inArray(projects.orderId, salesOrderIds), isNull(projects.deletedAt), ne(projects.status, 'cancelled')));
		// ADR-0014: orderId is nullable; a project without an order links to none.
		const ids = new Set<string>();
		for (const row of rows) {
			if (row.id !== null) ids.add(row.id);
		}
		return ids;
	}

	create(data: TProjectCreateData, outer?: TTx, onCreated?: (project: typeof projects.$inferSelect, tx: TTx) => Promise<unknown>) {
		return (outer ?? this.database).transaction(async (tx) => {
			const now = new Date();
			const [project] = await tx
				.insert(projects)
				.values({ ...data, createdAt: now, updatedAt: now })
				.returning();
			if (onCreated) await onCreated(project, tx);
			return project;
		});
	}

	async addContractValue(id: string, delta: number, tx?: TTx) {
		const [row] = await (tx ?? this.database)
			.update(projects)
			.set({ contractValue: sql`GREATEST(${projects.contractValue} + ${delta}, 0)`, updatedAt: new Date() })
			.where(this.live(id))
			.returning();
		return row ?? null;
	}

	async findByIds(ids: string[]) {
		if (ids.length === 0) return [];
		return this.database
			.select()
			.from(projects)
			.where(and(inArray(projects.id, ids), isNull(projects.deletedAt)));
	}

	async hasWork(projectId: string, orderId: string | null, tx?: TTx): Promise<boolean> {
		const db = tx ?? this.database;
		const any = async (query: Promise<{ id: string }[]>) => (await query).length > 0;
		const checks = await Promise.all([
			any(db.select({ id: evidence.id }).from(evidence).where(and(eq(evidence.projectId, projectId), isNull(evidence.deletedAt))).limit(1)),
			any(db.select({ id: handover.id }).from(handover).where(and(eq(handover.projectId, projectId), isNull(handover.deletedAt))).limit(1)),
			any(db.select({ id: warranties.id }).from(warranties).where(and(eq(warranties.projectId, projectId), isNull(warranties.deletedAt))).limit(1)),
			any(db.select({ id: costs.id }).from(costs).where(and(eq(costs.projectId, projectId), isNull(costs.deletedAt))).limit(1)),
			any(db.select({ id: siteAttendances.id }).from(siteAttendances).where(eq(siteAttendances.projectId, projectId)).limit(1)),
			orderId
				? any(
						db
							.select({ id: licenseContracts.id })
							.from(licenseContracts)
							.where(and(eq(licenseContracts.orderId, orderId), isNull(licenseContracts.deletedAt)))
							.limit(1),
					)
				: Promise.resolve(false),
		]);
		return checks.some(Boolean);
	}

	async update(id: string, data: TProjectHeaderData, tx?: TTx) {
		const [row] = await (tx ?? this.database)
			.update(projects)
			.set({ ...data, updatedAt: new Date() })
			.where(and(this.live(id), eq(projects.status, 'active')))
			.returning();
		return row ?? null;
	}

	async transition(id: string, data: TProjectTransition, tx?: TTx) {
		const [row] = await (tx ?? this.database)
			.update(projects)
			.set({ ...data, updatedAt: new Date() })
			.where(and(this.live(id), eq(projects.status, 'active')))
			.returning();
		return row ?? null;
	}

	// Evidence ---------------------------------------------------------------

	listEvidence(projectId: string) {
		return this.database
			.select()
			.from(evidence)
			.where(and(eq(evidence.projectId, projectId), isNull(evidence.deletedAt)))
			.orderBy(desc(evidence.createdAt), desc(evidence.id));
	}

	async findEvidence(projectId: string, evidenceId: string) {
		const [row] = await this.database
			.select()
			.from(evidence)
			.where(and(eq(evidence.id, evidenceId), eq(evidence.projectId, projectId), isNull(evidence.deletedAt)))
			.limit(1);
		return row ?? null;
	}

	async addEvidence(data: Parameters<IProjectRepository['addEvidence']>[0]) {
		const now = new Date();
		const [row] = await this.database
			.insert(evidence)
			.values({ ...data, createdAt: now, updatedAt: now })
			.returning();
		return row;
	}

	async removeEvidence(evidenceId: string, actorUserId: string) {
		const now = new Date();
		const [row] = await this.database
			.update(evidence)
			.set({ deletedAt: now, deletedBy: actorUserId, updatedAt: now })
			.where(and(eq(evidence.id, evidenceId), isNull(evidence.deletedAt)))
			.returning();
		return row ?? null;
	}

	// Costs ------------------------------------------------------------------

	listCosts(projectId: string) {
		return this.database
			.select()
			.from(costs)
			.where(and(eq(costs.projectId, projectId), isNull(costs.deletedAt)))
			.orderBy(desc(costs.costDate), desc(costs.id));
	}

	async costTotal(projectId: string): Promise<number> {
		const [row] = await this.database
			.select({ total: sql<string>`coalesce(sum(${costs.amount}), 0)` })
			.from(costs)
			.where(and(eq(costs.projectId, projectId), isNull(costs.deletedAt), isNull(costs.voidedAt)));
		return Number(row?.total ?? 0);
	}

	async addCost(data: Parameters<IProjectRepository['addCost']>[0], tx?: unknown) {
		const now = new Date();
		const [row] = await ((tx as TTx | undefined) ?? this.database)
			.insert(costs)
			.values({ ...data, createdAt: now, updatedAt: now })
			.returning();
		return row;
	}

	async voidCost(projectId: string, costId: string, actorUserId: string, reason: string, tx?: unknown) {
		const now = new Date();
		const [row] = await ((tx as TTx | undefined) ?? this.database)
			.update(costs)
			.set({ voidedBy: actorUserId, voidedAt: now, voidReason: reason, updatedAt: now })
			.where(
				and(
					eq(costs.id, costId),
					eq(costs.projectId, projectId),
					isNull(costs.deletedAt),
					isNull(costs.voidedAt),
				),
			)
			.returning();
		return row ?? null;
	}

	async voidLaborCostsByJournal(journalEntryId: string, actorUserId: string, reason: string, tx?: unknown): Promise<number> {
		const now = new Date();
		const rows = await ((tx as TTx | undefined) ?? this.database)
			.update(costs)
			.set({ voidedBy: actorUserId, voidedAt: now, voidReason: reason, updatedAt: now })
			.where(
				and(
					eq(costs.journalEntryId, journalEntryId),
					eq(costs.category, 'labor'),
					isNull(costs.deletedAt),
					isNull(costs.voidedAt),
				),
			)
			.returning({ id: costs.id });
		return rows.length;
	}

	async setCostJournal(costId: string, journalEntryId: string, tx?: unknown): Promise<void> {
		await ((tx as TTx | undefined) ?? this.database)
			.update(costs)
			.set({ journalEntryId, updatedAt: new Date() })
			.where(eq(costs.id, costId));
	}
}
