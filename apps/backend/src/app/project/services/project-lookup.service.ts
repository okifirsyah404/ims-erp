import type { TProjectSelect } from '@drizzle/schemas/project.schema';
import { SALES_FULFILMENT_SERVICE_TOKEN } from '@app/sale/constants/di';
import type { SalesFulfilmentService } from '@app/sale/services/sales-fulfilment.service';
import { inject, injectable } from 'tsyringe';
import { LICENSING_REPOSITORY_TOKEN, PROJECT_REPOSITORY_TOKEN, SITE_ATTENDANCE_REPOSITORY_TOKEN } from '../constants/di';
import type { ISiteAttendanceRepository } from '../contracts/site-attendance.repository.interface';
import type { ILicensingRepository } from '../contracts/licensing.contract';
import type { IProjectRepository } from '../contracts/project.repository.interface';

/**
 * Projects contract for the Sales and After-Sales modules: whether an order
 * has a live project, and plain project lookups (no caller visibility).
 * Depends only on the project repository, so Sales can ask while Projects
 * uses Sales' fulfilment contract, without a dependency cycle.
 */
@injectable()
export class ProjectLookupService {
	constructor(
		@inject(PROJECT_REPOSITORY_TOKEN)
		private readonly projects: Pick<IProjectRepository, 'findLiveBySalesOrder' | 'findById' | 'paginate'> &
			Partial<
				Pick<
					IProjectRepository,
					'tasksDoneBy' | 'hasActiveTask' | 'hasTaskInProject' | 'activeTaskProjects' | 'addCost' | 'voidLaborCostsByJournal' | 'costTotal'
				>
			>,
		/** ERP-0149: licence renewals for finance's cash forecast; optional for older tests. */
		@inject(LICENSING_REPOSITORY_TOKEN)
		private readonly licensing?: Pick<ILicensingRepository, 'paginateContracts'>,
		/** B-45: accepted site check-ins for the freelance pay recap; optional for older tests. */
		@inject(SITE_ATTENDANCE_REPOSITORY_TOKEN)
		private readonly siteAttendances?: Pick<ISiteAttendanceRepository, 'verifiedDays'>,
		/**
		 * DB-3-6: a renewal or add-on order joined a project its `order_id` does
		 * not name; Sale's repository-only fulfilment contract knows the order's
		 * `project_id`. Optional for older tests.
		 */
		@inject(SALES_FULFILMENT_SERVICE_TOKEN)
		private readonly sales?: Pick<SalesFulfilmentService, 'getOrder'>,
	) {}

	/** B-44 (LK-4): project tasks each user marked done between two dates (HR work reports). */
	tasksDoneBy(userIds: string[], from: string, to: string): Promise<{ userId: string; count: number }[]> {
		return this.projects.tasksDoneBy ? this.projects.tasksDoneBy(userIds, from, to) : Promise.resolve([]);
	}

	/**
	 * M09-7 (KL-10): whether the user has an open (`todo`/`in_progress`) task
	 * in an active project, or in `projectId` when given. Finance asks before
	 * an employee advance is requested or submitted. No caller visibility.
	 */
	hasActiveTask(userId: string, projectId?: string | null): Promise<boolean> {
		return this.projects.hasActiveTask ? this.projects.hasActiveTask(userId, projectId) : Promise.resolve(false);
	}

	/**
	 * M09-19 (BP-1): whether the user holds a task (any status) in the
	 * project. Finance asks before an employee files a travel claim, or
	 * settles an advance that named no project; the trip may be over and the
	 * task done by then. No caller visibility.
	 */
	hasTaskInProject(userId: string, projectId: string): Promise<boolean> {
		return this.projects.hasTaskInProject ? this.projects.hasTaskInProject(userId, projectId) : Promise.resolve(false);
	}

	/**
	 * PK-10 (KL 6.1, KL-10): the active projects where the user holds an open
	 * task. The employee portal shows them as today's field work and opens the
	 * advance menu when there is at least one. No caller visibility.
	 */
	activeTaskProjects(userId: string): Promise<Array<{ id: string; code: string; title: string }>> {
		return this.projects.activeTaskProjects ? this.projects.activeTaskProjects(userId) : Promise.resolve([]);
	}

	/**
	 * B-45 (KL-4): accepted site check-ins of the given employees between two
	 * business dates (HR's freelance pay recap). No caller visibility.
	 */
	verifiedSiteDays(
		employeeIds: string[],
		from: string,
		to: string,
	): Promise<{ employeeId: string; businessDate: string; projectId: string; projectCode: string }[]> {
		return this.siteAttendances ? this.siteAttendances.verifiedDays(employeeIds, from, to) : Promise.resolve([]);
	}

	/**
	 * M09-18 (KL-4): records a freelance wage as labor costs, one row per
	 * project, inside HR's pay transaction. The rows carry HR's accrual
	 * journal and post nothing themselves; they are voided with the wage.
	 * No caller visibility (finance pays; the project cost view needs
	 * `project:read_cost`).
	 */
	async recordLaborCosts(
		rows: { projectId: string; employeeId: string; costDate: string; amount: number; description: string; journalEntryId: string; actorUserId: string }[],
		tx: unknown,
	): Promise<void> {
		if (!this.projects.addCost) throw new Error('Project repository cannot record costs');
		for (const row of rows) {
			await this.projects.addCost(
				{
					projectId: row.projectId,
					category: 'labor',
					transportKind: null,
					employeeId: row.employeeId,
					costDate: row.costDate,
					amount: row.amount,
					description: row.description.slice(0, 300),
					receiptStorageKey: null,
					receiptFileName: null,
					receiptContentType: null,
					createdBy: row.actorUserId,
					// Paid out of a cash/bank account through the payment ledger.
					paymentSource: 'bank',
					reference: null,
					journalEntryId: row.journalEntryId,
				},
				tx,
			);
		}
	}

	/**
	 * M09-19 (BP-1, BP-5): records the travel lines of an approved settlement
	 * or claim as project costs, one row per line, inside Finance's approval
	 * transaction. The rows carry Finance's journal and post nothing
	 * themselves; `sourceType` keeps them from being voided in the project.
	 * No caller visibility.
	 */
	async recordTravelCosts(
		rows: {
			projectId: string;
			category: 'accommodation' | 'meal' | 'transport' | 'travel_ticket' | 'other';
			transportKind: 'fuel' | 'toll' | 'parking' | 'other' | null;
			employeeId: string | null;
			costDate: string;
			amount: number;
			description: string;
			receipt: { storageKey: string; fileName: string | null; contentType: string | null } | null;
			paymentSource: 'employee_advance' | 'employee_claim';
			sourceType: 'expense_settlement' | 'expense_claim';
			reference: string;
			journalEntryId: string;
			actorUserId: string;
		}[],
		tx: unknown,
	): Promise<void> {
		if (!this.projects.addCost) throw new Error('Project repository cannot record costs');
		for (const row of rows) {
			await this.projects.addCost(
				{
					projectId: row.projectId,
					category: row.category,
					transportKind: row.category === 'transport' ? row.transportKind : null,
					employeeId: row.employeeId,
					costDate: row.costDate,
					amount: row.amount,
					description: row.description.slice(0, 300),
					receiptStorageKey: row.receipt?.storageKey ?? null,
					receiptFileName: row.receipt?.fileName?.slice(0, 200) ?? null,
					receiptContentType: row.receipt?.contentType?.slice(0, 100) ?? null,
					createdBy: row.actorUserId,
					paymentSource: row.paymentSource,
					sourceType: row.sourceType,
					reference: row.reference.slice(0, 100),
					journalEntryId: row.journalEntryId,
				},
				tx,
			);
		}
	}

	/** M09-18: voids the labor costs of a voided freelance wage (by its accrual journal). */
	async voidLaborCosts(journalEntryId: string, actorUserId: string, reason: string, tx: unknown): Promise<number> {
		return this.projects.voidLaborCostsByJournal ? this.projects.voidLaborCostsByJournal(journalEntryId, actorUserId, reason, tx) : 0;
	}

	/** Active licence contracts ending on or before `until` (finance cash forecast, ERP-0149). */
	async renewalsDue(until: string): Promise<Array<{ id: string; code: string; customerName: string; endDate: string | null; billingCycle: string }>> {
		if (!this.licensing) return [];
		const page = await this.licensing.paginateContracts({ page: 1, limit: 100, status: 'active', dueBefore: until, sort: 'createdAt', order: 'desc' });
		return page.data.map((row) => ({ id: row.id, code: row.code, customerName: row.customerName, endDate: row.endDate, billingCycle: row.billingCycle }));
	}

	async hasLiveProject(orderId: string): Promise<boolean> {
		return !!(await this.liveProjectOfOrder(orderId));
	}

	/**
	 * The live project of an order (After-Sales warranty check, invoice and
	 * stock tagging), or `null`: the project the order created, else (DB-3-6)
	 * the project a renewal or add-on order joined.
	 */
	async liveProjectOfOrder(orderId: string): Promise<TProjectSelect | null> {
		const created = await this.projects.findLiveBySalesOrder(orderId);
		if (created || !this.sales) return created;
		const order = await this.sales.getOrder(orderId);
		if (!order?.projectId) return null;
		const joined = await this.projects.findById(order.projectId);
		return joined && joined.status !== 'cancelled' ? joined : null;
	}

	/** One project without caller visibility (After-Sales validates ticket links). */
	getProject(id: string): Promise<TProjectSelect | null> {
		return this.projects.findById(id);
	}

	/**
	 * ERP-0254 (G13, R-3 provisional): the margin of a project for an investor
	 * project-fund settlement: contract value minus the sum of its non-voided
	 * costs. Investor only settles a `closed` project, so the status comes
	 * along; a margin ≤ 0 means no share. `null` when the project is unknown.
	 * No caller visibility.
	 */
	async projectMargin(projectId: string): Promise<{
		projectId: string;
		code: string;
		title: string;
		status: TProjectSelect['status'];
		contractValue: number;
		projectCost: number;
		margin: number;
	} | null> {
		const project = await this.projects.findById(projectId);
		if (!project) return null;
		if (!this.projects.costTotal) throw new Error('Project repository cannot total costs');
		const projectCost = await this.projects.costTotal(project.id);
		const contractValue = project.contractValue ?? 0;
		return {
			projectId: project.id,
			code: project.code,
			title: project.title,
			status: project.status,
			contractValue,
			projectCost,
			margin: contractValue - projectCost,
		};
	}

	/**
	 * Active projects matching a search, for pickers in other modules
	 * (B-29: the warehouse issuing material to a project). Only the fields a
	 * picker shows; no costs and no caller visibility.
	 */
	async activeProjectOptions(search?: string): Promise<Array<{ id: string; code: string; title: string; customerName: string }>> {
		const page = await this.projects.paginate({ page: 1, limit: 20, search, status: 'active', sort: 'createdAt', order: 'desc' });
		return page.data.map((project) => ({
			id: project.id,
			code: project.code,
			title: project.title,
			customerName: project.customerName,
		}));
	}
}
