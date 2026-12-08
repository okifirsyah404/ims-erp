import { ORGANIZATION_SERVICE_TOKEN } from '@app/organization/constants/di';
import type { OrganizationService } from '@app/organization/services/organization.service';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import { PROJECT_KIND_STAGES, type ProjectKind, type ProjectStage, type TProjectSelect } from '@drizzle/schemas/project.schema';
import type { TTx } from '@drizzle/types';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import { LEAD_REPOSITORY_TOKEN, PROJECT_NUMBERING_SERVICE_TOKEN, PROJECT_REPOSITORY_TOKEN } from '../constants/di';
import type { ILeadRepository } from '../contracts/lead.repository.interface';
import type { IProjectRepository } from '../contracts/project.repository.interface';
import { EXPORTED_TASK_SERVICE_TOKEN } from '@app/task/constants/di';
import type { ExportedTaskService } from '@app/task/services/exported-task.service';
import { EXPORTED_TICKET_SERVICE_TOKEN } from '@app/ticket/constants/di';
import type { ExportedTicketService } from '@app/ticket/services/exported-ticket.service';
import { ProjectNotJoinableError } from '../errors/project.errors';
import type { ProjectNumberingService } from './project-numbering.service';

/** What the project needs from the order that creates it (sale module data, DB-3-6). */
export type TOrderForProject = {
	id: string;
	code: string;
	quotationCode: string;
	leadId: string | null;
	customerId: string | null;
	companyId: string | null;
	customerName: string;
	title: string;
	grandTotal: number;
	projectKind: ProjectKind;
};

/** The project badge on sales documents (WA-10-3). */
/** `stage` is a plain string across the module boundary (the vocabulary is the project module's). */
export type TProjectBadge = { id: string; code: string; stage: string; kind: ProjectKind };

/** What cancelling an order did to its project (DB-3-6). */
export type TOrderRelease =
	/** The order had no live project (nothing to do). */
	| { outcome: 'none' }
	/** The creating order's empty project was cancelled with it. */
	| { outcome: 'cancelled'; projectId: string }
	/** A joining order left: the project's contract value went down by its total. */
	| { outcome: 'lowered'; projectId: string }
	/** The creating order's project has work: the order cancel must be refused. */
	| { outcome: 'blocked'; projectId: string };

/** What the task module needs to know about the project of a project task (ADR-0035). */
export type TTaskProject = {
	id: string;
	code: string;
	title: string;
	status: TProjectSelect['status'];
	kind: ProjectKind;
	picUserId: string | null;
	/** The stages of the project's kind, in order. */
	stages: readonly ProjectStage[];
};

/**
 * Project contract for the Sale module (BE-3-6, ERP-0328): every sales order
 * creates its project in the order's own transaction, or joins the project
 * its SPH named (a renewal or an add-on).
 *
 * @remarks
 * Depends only on project repositories, the project numbering and the
 * organization/permission lookups (never on Sale), so Sale can call it while
 * Projects reads Sale's fulfilment contract, without a dependency cycle.
 * No caller visibility: Sale authorizes its own routes.
 */
@injectable()
export class ExportedProjectService {
	constructor(
		@inject(PROJECT_REPOSITORY_TOKEN)
		private readonly projects: Pick<
			IProjectRepository,
			'create' | 'findById' | 'findByIds' | 'findLiveBySalesOrder' | 'addContractValue' | 'hasWork' | 'transition' | 'idsLedBy'
		>,
		@inject(LEAD_REPOSITORY_TOKEN) private readonly leads: Pick<ILeadRepository, 'findById'>,
		@inject(PROJECT_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<ProjectNumberingService, 'next'>,
		@inject(ORGANIZATION_SERVICE_TOKEN) private readonly organizations: Pick<OrganizationService, 'getMemberRole'>,
		@inject(PERMISSION_RESOLVER_TOKEN) private readonly permissions: Pick<IPermissionResolver, 'hasPermission'>,
		/** A service ticket on the project counts as work (order cancel rule); optional for unit tests. */
		@inject(EXPORTED_TICKET_SERVICE_TOKEN) private readonly tickets?: Pick<ExportedTicketService, 'hasProjectTickets'>,
		/** ADR-0035: the default checklist and the worked-task check live in the task module (repository-only facade). */
		@inject(EXPORTED_TASK_SERVICE_TOKEN) private readonly tasks?: Pick<ExportedTaskService, 'seedStageTasks' | 'hasWorkedTask'>,
	) {}

	/** First PIC: the lead owner when they may lead projects (`project:update`), else none. */
	private async firstPic(leadId: string | null, organizationId: string | null | undefined): Promise<string | null> {
		if (!leadId || !organizationId) return null;
		const lead = await this.leads.findById(leadId);
		const owner = lead?.ownerUserId;
		if (!owner) return null;
		const role = await this.organizations.getMemberRole(organizationId, owner);
		if (!role) return null;
		const roles = role.split(',').map((name) => name.trim());
		return (await this.permissions.hasPermission(organizationId, roles, { project: ['update'] })) ? owner : null;
	}

	/**
	 * Creates the project of a new sales order inside the order's transaction:
	 * numbered from the project numbering, `preparation` stage, the order's
	 * kind and grand total as the contract value, the default checklist of the
	 * kind, and the lead owner as PIC when they may lead projects.
	 */
	async createForOrder(
		order: TOrderForProject,
		actor: { userId: string; organizationId?: string | null },
		tx?: TTx,
	): Promise<TProjectSelect> {
		const picUserId = await this.firstPic(order.leadId, actor.organizationId);
		const today = businessDateOf();
		return this.projects.create(
			{
				code: await this.numbering.next('project', tx, new Date(`${today}T12:00:00+07:00`)),
				orderId: order.id,
				orderCode: order.code,
				quotationCode: order.quotationCode,
				customerId: order.customerId,
				companyId: order.companyId,
				leadId: order.leadId,
				customerName: order.customerName,
				title: order.title,
				contractValue: order.grandTotal,
				kind: order.projectKind,
				picUserId,
				targetStartDate: null,
				targetEndDate: null,
				notes: null,
				createdBy: actor.userId,
			},
			tx,
			// ADR-0035 (Q10): the default checklist, in the same transaction.
			async (project, inner) => this.tasks?.seedStageTasks(project.id, order.projectKind, inner, actor.userId),
		);
	}

	/**
	 * The project an SPH may name for a renewal or add-on: live, not
	 * cancelled, of the same customer.
	 *
	 * @throws {ProjectNotJoinableError} Missing, cancelled, deleted or of another customer
	 */
	async assertProjectOfCustomer(projectId: string, customerId: string | null): Promise<TProjectBadge> {
		const project = await this.projects.findById(projectId);
		if (!project || project.status === 'cancelled' || !customerId || project.customerId !== customerId) {
			throw new ProjectNotJoinableError();
		}
		return { id: project.id, code: project.code, stage: project.stage, kind: project.kind };
	}

	/**
	 * A renewal or add-on order joins its project: the contract value grows by
	 * the order total. `project.projects.order_id` keeps the creating order.
	 *
	 * @throws {ProjectNotJoinableError} The project was cancelled or removed meanwhile
	 */
	async attachOrder(projectId: string, order: { grandTotal: number }, tx?: TTx): Promise<TProjectSelect> {
		const project = await this.projects.findById(projectId);
		if (!project || project.status === 'cancelled') throw new ProjectNotJoinableError();
		const updated = await this.projects.addContractValue(projectId, order.grandTotal, tx);
		if (!updated) throw new ProjectNotJoinableError();
		return updated;
	}

	/**
	 * Cancelling an order, inside the order's transaction. The creating
	 * order's project is cancelled with it while it is still an empty
	 * `preparation` project: no evidence, worked task, BAST, warranty,
	 * licence, cost, site visit, service ticket or other live order (Sale,
	 * which owns the orders, says whether others joined). Otherwise the cancel
	 * is `blocked`. A joining order only lowers the contract value by its total.
	 */
	async releaseOrder(
		order: { id: string; code: string; grandTotal: number; projectId: string | null },
		options: { actorUserId: string; hasOtherOrders: boolean },
		reason: string,
		tx?: TTx,
	): Promise<TOrderRelease> {
		const project = order.projectId ? await this.projects.findById(order.projectId) : await this.projects.findLiveBySalesOrder(order.id);
		if (!project || project.status === 'cancelled') return { outcome: 'none' };
		if (project.orderId !== order.id) {
			await this.projects.addContractValue(project.id, -order.grandTotal, tx);
			return { outcome: 'lowered', projectId: project.id };
		}
		const actorUserId = options.actorUserId;
		if (
			options.hasOtherOrders ||
			project.status !== 'active' ||
			project.stage !== 'preparation' ||
			(await this.projects.hasWork(project.id, order.id, tx)) ||
			(this.tasks ? await this.tasks.hasWorkedTask(project.id, tx) : false) ||
			(this.tickets ? await this.tickets.hasProjectTickets(project.id) : false)
		) {
			return { outcome: 'blocked', projectId: project.id };
		}
		const cancelled = await this.projects.transition(
			project.id,
			{ status: 'cancelled', cancelledBy: actorUserId, cancelledAt: new Date(), cancelReason: `SO ${order.code} dibatalkan: ${reason}`.slice(0, 1000) },
			tx,
		);
		return cancelled ? { outcome: 'cancelled', projectId: project.id } : { outcome: 'blocked', projectId: project.id };
	}

	/**
	 * ADR-0035: the project of a project task (task module checks), or `null`
	 * when missing or removed. No caller visibility; the task module applies
	 * the project visibility rule itself.
	 */
	async taskProject(id: string): Promise<TTaskProject | null> {
		const project = await this.projects.findById(id);
		if (!project) return null;
		return {
			id: project.id,
			code: project.code,
			title: project.title,
			status: project.status,
			kind: project.kind,
			picUserId: project.picUserId,
			stages: PROJECT_KIND_STAGES[project.kind],
		};
	}

	/** ADR-0035: the live projects a user leads (task list visibility). */
	projectIdsLedBy(userId: string): Promise<string[]> {
		return this.projects.idsLedBy(userId);
	}

	/** Project badges by id (sales document headers); unknown or removed ids are left out. */
	async badges(ids: (string | null | undefined)[]): Promise<Map<string, TProjectBadge>> {
		const unique = [...new Set(ids.filter((id): id is string => !!id))];
		const rows = await this.projects.findByIds(unique);
		return new Map(rows.map((row) => [row.id, { id: row.id, code: row.code, stage: row.stage, kind: row.kind }]));
	}

	/** One badge, or `null`. */
	async badge(id: string | null | undefined): Promise<TProjectBadge | null> {
		if (!id) return null;
		return (await this.badges([id])).get(id) ?? null;
	}
}
