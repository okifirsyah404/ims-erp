import { EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN } from '@app/human-resource/constants/di';
import type { ExportedEmployeeService } from '@app/human-resource/services/exported-employee.service';
import { PROJECT_BUDGET_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { ProjectBudgetService } from '@app/finance/services/project-budget.service';
import { EXPORTED_NOTIFICATION_SERVICE_TOKEN } from '@app/notification/constants/di';
import type { ExportedNotificationService } from '@app/notification/services/exported-notification.service';
import { ORGANIZATION_SERVICE_TOKEN } from '@app/organization/constants/di';
import { PROJECT_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { ProjectNumberingService } from './project-numbering.service';
import type { OrganizationService } from '@app/organization/services/organization.service';
import { EXPORTED_ORDER_SERVICE_TOKEN, SALES_FULFILMENT_SERVICE_TOKEN } from '@app/sale/constants/di';
import { EXPORTED_INVOICE_SERVICE_TOKEN } from '@app/sale/constants/ar-di';
import type { IExportedInvoiceService } from '@app/sale/contracts/exported-invoice.contract';
import type { ExportedOrderService } from '@app/sale/services/exported-order.service';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import type { SalesFulfilmentService } from '@app/sale/services/sales-fulfilment.service';
import { USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { UserService } from '@app/user/services/user.service';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import {
	type EvidenceKind,
	PROJECT_KIND_STAGES,
	type ProjectStage,
	REQUIRED_EVIDENCE,
	type TaskStatus,
	type TCostSelect,
	type TEvidenceSelect,
	type TProjectSelect,
	type TTaskSelect,
} from '@drizzle/schemas/project.schema';
import type { ErpPermissionRequest, TPaginationResult } from '@ims-erp/common';
import { businessDateOf } from '@utils/business-date.util';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import { inject, injectable } from 'tsyringe';
import { EXPORTED_INVENTORY_SERVICE_TOKEN } from '@app/inventory/constants/di';
import type { ExportedInventoryService } from '@app/inventory/services/exported-inventory.service';
import type { TTx } from '@drizzle/types';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { POSTING_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { PostingService } from '@app/finance/services/posting.service';
import { LEAD_REPOSITORY_TOKEN, MEAL_ALLOWANCE_SERVICE_TOKEN, PROJECT_REPOSITORY_TOKEN } from '../constants/di';
import type { ILeadRepository } from '../contracts/lead.repository.interface';
import { computeMealAllowance, type MealAllowanceService, type TMealAllowance } from './meal-allowance.service';
import type {
	TCostBodyRequest,
	TEvidenceUploadRequest,
	TProjectListQuery,
	TTaskBodyRequest,
	TUpdateProjectRequest,
} from '../contracts/project.contract';
import type {
	IProjectRepository,
	TProjectStats,
	TTaskData,
} from '../contracts/project.repository.interface';
import {
	ProjectChildNotFoundError,
	ProjectCostEmployeeError,
	ProjectCostVoidedError,
	ProjectCostFinanceSourceError,
	ProjectCostLaborError,
	ProjectDatesError,
	ProjectEvidenceMissingError,
	ProjectFileError,
	ProjectForbiddenError,
	ProjectKindChangeBlockedError,
	ProjectNotActiveError,
	ProjectNotFoundError,
	ProjectPicRequiredError,
	ProjectStaffError,
	ProjectStageNotForKindError,
} from '../errors/project.errors';
import { PROJECT_FILE_MAX_BYTES, cleanFileName, sniffProjectFile } from '../utils/project-files';

/** Server-derived caller context (see the controller). */
export type TProjectContext = {
	organizationId: string;
	actorUserId: string;
	/** Managers, finance, auditors and ticket managers see every project. */
	canViewAll: boolean;
	/** `project:read_cost`: direct costs and material value. */
	canSeeCost: boolean;
	/** `task:assign`: may move any task (others only their own). */
	canAssignTasks: boolean;
	/** `project:update`: may remove anyone's evidence. */
	canManage: boolean;
};

export type TPerson = { userId: string; name: string };
/** B-45 (KL-9): a task assignee choice with its placement / employment type label (null when not an employee). */
/** `employeeId`: B-48, the person a project cost can belong to (`null` = member without an employee record). */
export type TWorker = TPerson & { placement: string | null; employmentType: string | null; employeeId: string | null };
export type TProjectView = TProjectSelect & { pic: TPerson | null };
export type TTaskView = TTaskSelect & { assignee: TPerson | null };
export type TEvidenceView = TEvidenceSelect & { url: string; uploader: TPerson | null };
export type TCostView = TCostSelect & {
	receiptUrl: string | null;
	/** B-48: the person the cost belongs to, `null` for a project-wide cost. */
	employee: { id: string; code: string; name: string } | null;
};

export type TCosts = {
	entries: TCostView[];
	/** Valid manual entries (IDR minor units). */
	directTotal: number;
	/** Goods shipped by the order's delivery notes, at their issue cost. */
	materials: { id: string; code: string; shippedAt: Date | null; value: number }[];
	materialTotal: number;
	total: number;
	contractValue: number;
	/** B-48 (BP view): valid manual entries per category, largest first. */
	byCategory: { category: TCostSelect['category']; total: number }[];
	/** B-48: valid manual entries per person; `employee` is `null` for project-wide costs. */
	byPerson: { employee: { id: string; code: string; name: string } | null; total: number }[];
	/** B-48 (BP-2): daily meal allowance from verified site visits; display only, not in `total`. */
	mealAllowance: TMealAllowance;
};

export type TProjectDetail = TProjectView & {
	tasks: TTaskView[];
	evidence: TEvidenceView[];
	/** Which closing evidence exists (function test, training, signed BAST). */
	evidenceComplete: Record<'testing' | 'training' | 'bast', boolean>;
	/** DB-3-6: the stages of the project's kind, in order. */
	stages: ProjectStage[];
	/** DB-3-6: the evidence kinds closing needs for the project's kind. */
	requiredEvidence: EvidenceKind[];
	/** Active, a PIC is set and the closing evidence of the kind exists. */
	canClose: boolean;
	/** `null` without `project:read_cost`. */
	costs: TCosts | null;
};

/** The project sales summary (BE-3-6); money is `null` without `invoice:read`. */
export type TProjectSalesSummary = {
	lead: { id: string; reference: string | null; status: string } | null;
	/** Every live order of the project: the creating order first, then renewals and add-ons by date. */
	orders: Array<{
		/** The order that created the project (the others joined it). */
		isCreatingOrder: boolean;
		quotation: { id: string; code: string; revision: number; status: string } | null;
		order: { id: string; code: string; status: string; orderDate: string; total: number | null };
	}>;
	invoices: Array<{
		id: string;
		orderId: string | null;
		number: string | null;
		termKind: string | null;
		date: string | null;
		dueDate: string | null;
		total: number | null;
		paid: number | null;
		outstanding: number | null;
		status: string;
	}>;
	/** Down-payment invoices (term `down_payment`) that are not void or cancelled. */
	downPayments: Array<{ id: string; number: string | null; date: string | null; amount: number | null }>;
	/** Receipts of the invoices (not voided or reversed). */
	receipts: Array<{ id: string; invoiceId: string; number: string; date: string | null; amount: number | null }>;
	deliveryNotes: Array<{ id: string; orderId: string; number: string; date: string; warehouseName: string | null; status: string }>;
	returns: Array<{ id: string; orderId: string; number: string | null; date: string; status: string }>;
	/** `null` without `invoice:read`. */
	totals: { contractValue: number; invoiced: number; paid: number; outstanding: number } | null;
};

/** Invoices that no longer count (void or cancelled). */
const DEAD_INVOICE_STATUSES = new Set(['void', 'cancelled']);
/** Receipts that no longer count. */
const DEAD_RECEIPT_STATUSES = new Set(['reversed', 'void']);

const FILE_URL_TTL_SECONDS = 600;

/**
 * Projects and their execution (M07 part 1, ADR-0011 step 6a).
 *
 * @remarks
 * - A project is created by the Sale module with its sales order, in the
 *   order's transaction (`ExportedProjectService`, BE-3-6); renewal and
 *   add-on orders join it. There is no manual create.
 * - Stages and closing evidence follow the kind (`with_installation` /
 *   `without_installation`, DB-3-6).
 * - The PIC must be a member of the caller's organization who can manage
 *   projects (`project:update`); task assignees must be able to work tasks
 *   (`task:update`).
 * - Visibility: see {@link TProjectContext.canViewAll}; everyone else only
 *   sees projects they lead or have a task in (404 otherwise).
 * - Closing needs a PIC and the evidence of the kind; costs
 *   are visible only with `project:read_cost`.
 * - Nothing is hard-deleted: tasks and evidence are soft-removed, costs voided.
 */
@injectable()
export class ProjectService {
	constructor(
		@inject(PROJECT_REPOSITORY_TOKEN) private readonly repository: IProjectRepository,
		@inject(SALES_FULFILMENT_SERVICE_TOKEN)
		private readonly sales: Pick<SalesFulfilmentService, 'shippedMaterials'> & Partial<Pick<SalesFulfilmentService, 'orderIdsOfProject'>>,
		@inject(ORGANIZATION_SERVICE_TOKEN)
		private readonly organizations: Pick<OrganizationService, 'getMemberRole' | 'listMembers'>,
		@inject(PERMISSION_RESOLVER_TOKEN) private readonly permissions: Pick<IPermissionResolver, 'hasPermission'>,
		@inject(USER_SERVICE_TOKEN) private readonly users: Pick<UserService, 'getUser'>,
		@inject(PROJECT_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<ProjectNumberingService, 'next'>,
		@inject(OBJECT_STORAGE_TOKEN) private readonly storage: Pick<IObjectStorage, 'put' | 'presignGet'>,
		/** ERP-0141: every direct cost posts to the GL in the same transaction. */
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions?: ITransactionRunner,
		@inject(POSTING_SERVICE_TOKEN)
		private readonly posting?: Pick<PostingService, 'postBusinessEvent' | 'reverse'>,
			/** ERP-0146: the project budget check on cost entry. */
		@inject(PROJECT_BUDGET_SERVICE_TOKEN)
		private readonly budgets?: Pick<ProjectBudgetService, 'check'>,
		/** B-29: material taken out by manual stock issues for this project. */
		@inject(EXPORTED_INVENTORY_SERVICE_TOKEN)
		private readonly inventory?: Pick<ExportedInventoryService, 'projectMaterialMovements'>,
		/** B-45 (KL-9): every active employee with a login can be a task assignee. */
		@inject(EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN)
		private readonly employees?: Pick<ExportedEmployeeService, 'activeWorkers'> & Partial<Pick<ExportedEmployeeService, 'findEmployeeById' | 'names'>>,
		/** B-35: the assignee hears about a new task and its due date. */
		@inject(EXPORTED_NOTIFICATION_SERVICE_TOKEN)
		private readonly notifications?: Pick<ExportedNotificationService, 'notify'>,
		/** B-48 (BP-2): the daily meal allowance shown with the costs. */
		@inject(MEAL_ALLOWANCE_SERVICE_TOKEN)
		private readonly mealAllowance?: Pick<MealAllowanceService, 'forProject'>,
		/** BE-3-6: the orders, SPHs, deliveries and returns of the project (sales summary). */
		@inject(EXPORTED_ORDER_SERVICE_TOKEN)
		private readonly orders?: Pick<ExportedOrderService, 'projectOrders'>,
		/** BE-3-6: the invoices and receipts of the project's orders. */
		@inject(EXPORTED_INVOICE_SERVICE_TOKEN)
		private readonly invoices?: Pick<IExportedInvoiceService, 'invoicesOfOrders'>,
		/** BE-3-6: warehouse names of the delivery notes. */
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses?: Pick<ExportedWarehouseService, 'getNameMap'>,
		/** BE-3-6: the lead code of the summary. */
		@inject(LEAD_REPOSITORY_TOKEN)
		private readonly leads?: Pick<ILeadRepository, 'findById'>,
	) {}

	// Visibility -------------------------------------------------------------

	/** The visible project or 404 (also used by the handover service, step 6b). */
	async require(ctx: TProjectContext, id: string): Promise<TProjectSelect> {
		const project = await this.repository.findById(id);
		if (!project || (!ctx.canViewAll && !(await this.repository.isInvolved(id, ctx.actorUserId)))) {
			throw new ProjectNotFoundError();
		}
		return project;
	}

	private async requireActive(ctx: TProjectContext, id: string): Promise<TProjectSelect> {
		const project = await this.require(ctx, id);
		if (project.status !== 'active') throw new ProjectNotActiveError();
		return project;
	}

	private async people(userIds: (string | null | undefined)[]): Promise<Map<string, TPerson>> {
		const ids = [...new Set(userIds.filter((id): id is string => !!id))];
		const found = await Promise.all(ids.map((id) => this.users.getUser(id)));
		return new Map(found.flatMap((user) => (user ? [[user.id, { userId: user.id, name: user.name }] as const] : [])));
	}

	private async memberCan(organizationId: string, userId: string, request: ErpPermissionRequest): Promise<boolean> {
		const role = await this.organizations.getMemberRole(organizationId, userId);
		if (!role) return false;
		return this.permissions.hasPermission(organizationId, role.split(',').map((name) => name.trim()), request);
	}

	private async assertPic(ctx: TProjectContext, userId: string) {
		if (!(await this.memberCan(ctx.organizationId, userId, { project: ['update'] }))) throw new ProjectStaffError('pic');
	}

	/** B-45 (KL-9): a task assignee works tasks (`task:update`) or is an active employee with a login. */
	private async assertAssignee(ctx: TProjectContext, userId: string | null | undefined) {
		if (!userId || (await this.memberCan(ctx.organizationId, userId, { task: ['update'] }))) return;
		const employees = (await this.employees?.activeWorkers(ctx.organizationId)) ?? [];
		if (!employees.some((employee) => employee.userId === userId)) throw new ProjectStaffError('assignee');
	}

	// Queries ----------------------------------------------------------------

	async list(ctx: TProjectContext, query: TProjectListQuery): Promise<TPaginationResult<TProjectView>> {
		const result = await this.repository.paginate({ ...query, involvedUserId: ctx.canViewAll ? undefined : ctx.actorUserId });
		const people = await this.people(result.data.map((project) => project.picUserId));
		return { meta: result.meta, data: result.data.map((project) => ({ ...project, pic: project.picUserId ? (people.get(project.picUserId) ?? null) : null })) };
	}

	/**
	 * Dashboard counts (M01) over the caller's visible projects.
	 *
	 * @remarks
	 * Reuses the {@link list} visibility rule: a caller without `canViewAll`
	 * only counts projects they lead or hold a live task in, so the aggregate
	 * cannot reveal a project the list would hide.
	 */
	async stats(ctx: TProjectContext): Promise<TProjectStats> {
		return this.repository.stats({
			involvedUserId: ctx.canViewAll ? undefined : ctx.actorUserId,
			today: businessDateOf(),
		});
	}

	/**
	 * Members of the caller's organization who can lead projects / work tasks.
	 * B-45 (KL-9): the workers are also every active employee with a login
	 * (office, field, freelance), labelled with placement and employment type.
	 */
	async staff(ctx: TProjectContext): Promise<{ pics: TPerson[]; workers: TWorker[] }> {
		const members = await this.organizations.listMembers(ctx.organizationId, { page: 1, limit: 100 });
		const byRole = new Map<string, Promise<[boolean, boolean]>>();
		const verdict = (role: string) => {
			if (!byRole.has(role)) {
				const roles = role.split(',').map((name) => name.trim());
				byRole.set(
					role,
					Promise.all([
						this.permissions.hasPermission(ctx.organizationId, roles, { project: ['update'] }),
						this.permissions.hasPermission(ctx.organizationId, roles, { task: ['update'] }),
					]),
				);
			}
			return byRole.get(role)!;
		};
		const employees = new Map(((await this.employees?.activeWorkers(ctx.organizationId)) ?? []).map((employee) => [employee.userId, employee]));
		const pics: TPerson[] = [];
		const workers = new Map<string, TWorker>();
		for (const member of members.data) {
			const [leads, works] = await verdict(member.role);
			const person = { userId: member.userId, name: member.user?.name ?? member.userId };
			if (leads) pics.push(person);
			if (works) {
				const employee = employees.get(member.userId);
				workers.set(member.userId, {
					...person,
					placement: employee?.placement ?? null,
					employmentType: employee?.employmentType ?? null,
					employeeId: employee?.employeeId ?? null,
				});
			}
		}
		for (const employee of employees.values()) {
			if (!workers.has(employee.userId)) {
				workers.set(employee.userId, {
					userId: employee.userId,
					name: employee.name,
					placement: employee.placement,
					employmentType: employee.employmentType,
					employeeId: employee.employeeId,
				});
			}
		}
		const byName = (a: TPerson, b: TPerson) => a.name.localeCompare(b.name);
		return { pics: pics.sort(byName), workers: [...workers.values()].sort(byName) };
	}

	async get(ctx: TProjectContext, id: string): Promise<TProjectDetail> {
		const project = await this.require(ctx, id);
		const orderId = project.orderId;
		// DB-3-6: goods shipped on renewal and add-on orders count too.
		const joined = ctx.canSeeCost && this.sales.orderIdsOfProject ? await this.sales.orderIdsOfProject(id) : [];
		const orderIds = [...new Set([...(orderId ? [orderId] : []), ...joined])];
		const [tasks, evidence, costs, materials] = await Promise.all([
			this.repository.listTasks(id),
			this.repository.listEvidence(id),
			ctx.canSeeCost ? this.repository.listCosts(id) : Promise.resolve(null),
			// ADR-0014: a project without a sales order has no shipped materials;
			// B-29 adds what was issued from stock for the project by hand.
			ctx.canSeeCost
				? Promise.all([
						Promise.all(orderIds.map((order) => this.sales.shippedMaterials(order))).then((lists) => lists.flat()),
						this.inventory ? this.inventory.projectMaterialMovements(id) : Promise.resolve([]),
					]).then(([shipped, manual]) => [...shipped, ...manual])
				: Promise.resolve(null),
		]);
		const people = await this.people([
			project.picUserId,
			...tasks.map((task) => task.assigneeUserId),
			...evidence.map((file) => file.uploadedBy),
		]);
		const has = (kind: EvidenceKind) => evidence.some((file) => file.kind === kind);
		const required = REQUIRED_EVIDENCE[project.kind];
		return {
			...project,
			pic: project.picUserId ? (people.get(project.picUserId) ?? null) : null,
			tasks: tasks.map((task) => ({ ...task, assignee: task.assigneeUserId ? (people.get(task.assigneeUserId) ?? null) : null })),
			evidence: evidence.map((file) => ({
				...file,
				url: this.storage.presignGet(file.storageKey, { fileName: file.fileName, expiresIn: FILE_URL_TTL_SECONDS, inline: true }),
				uploader: file.uploadedBy ? (people.get(file.uploadedBy) ?? null) : null,
			})),
			evidenceComplete: { testing: has('testing'), training: has('training'), bast: has('bast') },
			stages: [...PROJECT_KIND_STAGES[project.kind]],
			requiredEvidence: [...required],
			canClose: project.status === 'active' && !!project.picUserId && required.every(has),
			costs: costs && materials ? await this.costSummary(ctx.organizationId, project, costs, materials) : null,
		};
	}

	private async costSummary(organizationId: string, project: TProjectSelect, costs: TCostSelect[], materials: TCosts['materials']): Promise<TCosts> {
		const valid = costs.filter((cost) => !cost.voidedAt);
		const directTotal = valid.reduce((sum, cost) => sum + cost.amount, 0);
		const materialTotal = materials.reduce((sum, note) => sum + note.value, 0);
		// B-48: the people of the costs, through the HR contract.
		const ids = costs.flatMap((cost) => (cost.employeeId ? [cost.employeeId] : []));
		const names = ids.length > 0 && this.employees?.names ? await this.employees.names(ids) : new Map<string, { code: string; name: string }>();
		const personOf = (employeeId: string | null) => {
			if (!employeeId) return null;
			const found = names.get(employeeId);
			return { id: employeeId, code: found?.code ?? '', name: found?.name ?? '' };
		};
		const sumBy = <K>(key: (cost: TCostSelect) => K) => {
			const totals = new Map<K, number>();
			for (const cost of valid) totals.set(key(cost), (totals.get(key(cost)) ?? 0) + cost.amount);
			return [...totals.entries()].sort((a, b) => b[1] - a[1]);
		};
		const mealAllowance = this.mealAllowance
			? await this.mealAllowance.forProject(organizationId, project.id)
			: computeMealAllowance([], { inTown: null, outOfTown: null }, new Map());
		return {
			mealAllowance,
			byCategory: sumBy((cost) => cost.category).map(([category, total]) => ({ category, total })),
			byPerson: sumBy((cost) => cost.employeeId).map(([employeeId, total]) => ({ employee: personOf(employeeId), total })),
			entries: costs.map((cost) => ({
				...cost,
				employee: personOf(cost.employeeId),
				receiptUrl: cost.receiptStorageKey
					? this.storage.presignGet(cost.receiptStorageKey, {
							fileName: cost.receiptFileName ?? 'nota',
							expiresIn: FILE_URL_TTL_SECONDS,
							inline: true,
						})
					: null,
			})),
			directTotal,
			materials,
			materialTotal,
			total: directTotal + materialTotal,
			contractValue: project.contractValue,
		};
	}

	// Project ----------------------------------------------------------------

	/**
	 * Edits PIC, site, dates, stage, notes and (DB-3-6) the kind of an active
	 * project. The stage must be one of the kind's stages. The kind becomes
	 * `with_installation` any time; it goes back to `without_installation`
	 * only while the project has no installation, function-test or training
	 * evidence and is at preparation, delivery or handover.
	 *
	 * @throws {ProjectStageNotForKindError} The stage is not used by the kind
	 * @throws {ProjectKindChangeBlockedError} Installation work exists
	 */
	async update(ctx: TProjectContext, id: string, body: TUpdateProjectRequest): Promise<TProjectSelect> {
		const project = await this.requireActive(ctx, id);
		if (body.picUserId) await this.assertPic(ctx, body.picUserId);
		if (body.targetStartDate && body.targetEndDate && body.targetEndDate < body.targetStartDate) throw new ProjectDatesError();
		const kind = body.kind ?? project.kind;
		// Only closing reaches the warranty stage.
		const stage = body.stage === 'warranty' ? 'handover' : body.stage;
		if (!PROJECT_KIND_STAGES[kind].includes(stage)) throw new ProjectStageNotForKindError(stage);
		if (kind === 'without_installation' && project.kind === 'with_installation') {
			const evidence = await this.repository.listEvidence(id);
			const tasks = await this.repository.listTasks(id);
			const installationStages = new Set<ProjectStage>(['installation', 'testing', 'training']);
			const taskStage = new Map(tasks.map((task) => [task.id, task.stage]));
			const installationWork = evidence.some(
				(file) =>
					file.kind === 'testing' ||
					file.kind === 'training' ||
					(file.taskId !== null && installationStages.has(taskStage.get(file.taskId) ?? 'preparation')),
			);
			if (installationWork || installationStages.has(project.stage)) throw new ProjectKindChangeBlockedError();
		}
		const updated = await this.repository.update(id, {
			picUserId: body.picUserId ?? null,
			siteName: body.siteName,
			targetStartDate: body.targetStartDate ?? null,
			targetEndDate: body.targetEndDate ?? null,
			stage,
			notes: body.notes,
			kind,
		});
		if (!updated) throw new ProjectNotActiveError();
		return updated;
	}

	/**
	 * BE-3-6: the sales documents of the project: lead, every order with its
	 * SPH, invoices with paid/outstanding, down payments, receipts, delivery
	 * notes, returns and totals. Money is `null` without `invoice:read`.
	 */
	async salesSummary(ctx: TProjectContext, id: string, canSeeMoney: boolean): Promise<TProjectSalesSummary> {
		const project = await this.require(ctx, id);
		const money = (value: number) => (canSeeMoney ? value : null);
		const [orders, lead] = await Promise.all([
			this.orders ? this.orders.projectOrders(id, project.orderId) : Promise.resolve([]),
			project.leadId && this.leads ? this.leads.findById(project.leadId) : Promise.resolve(null),
		]);
		const orderIds = orders.map((entry) => entry.order.id);
		const invoiceRows = this.invoices && orderIds.length > 0 ? await this.invoices.invoicesOfOrders(ctx.organizationId, orderIds) : [];
		const warehouseIds = orders.flatMap((entry) => entry.deliveryNotes.flatMap((note) => (note.warehouseId ? [note.warehouseId] : [])));
		const warehouseNames = this.warehouses && warehouseIds.length > 0 ? await this.warehouses.getNameMap([...new Set(warehouseIds)]) : new Map<string, string>();
		const liveInvoices = invoiceRows.filter((row) => !DEAD_INVOICE_STATUSES.has(row.invoice.status));
		const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
		return {
			lead: lead ? { id: lead.id, reference: lead.reference, status: lead.status } : null,
			orders: orders.map((entry) => ({
				isCreatingOrder: entry.order.id === project.orderId,
				quotation: entry.quotation,
				order: {
					id: entry.order.id,
					code: entry.order.code,
					status: entry.order.status,
					orderDate: entry.order.orderDate,
					total: money(entry.order.grandTotal),
				},
			})),
			invoices: invoiceRows.map(({ invoice }) => ({
				id: invoice.id,
				orderId: invoice.orderId,
				number: invoice.code,
				termKind: invoice.termKind,
				date: invoice.issueDate,
				dueDate: invoice.dueDate,
				total: money(invoice.grandTotal),
				paid: money(invoice.paidTotal),
				outstanding: money(invoice.outstandingTotal),
				status: invoice.status,
			})),
			downPayments: liveInvoices
				.filter((row) => row.invoice.termKind === 'down_payment')
				.map(({ invoice }) => ({ id: invoice.id, number: invoice.code, date: invoice.issueDate, amount: money(invoice.grandTotal) })),
			receipts: liveInvoices.flatMap((row) =>
				row.receipts
					.filter((receipt) => !DEAD_RECEIPT_STATUSES.has(receipt.status))
					.map((receipt) => ({
						id: receipt.id,
						invoiceId: receipt.invoiceId,
						number: receipt.code,
						date: receipt.receivedDate,
						amount: money(receipt.amount),
					})),
			),
			deliveryNotes: orders.flatMap((entry) =>
				entry.deliveryNotes.map((note) => ({
					id: note.id,
					orderId: entry.order.id,
					number: note.code,
					date: note.deliveryDate,
					warehouseName: note.warehouseId ? (warehouseNames.get(note.warehouseId) ?? null) : null,
					status: note.status,
				})),
			),
			returns: orders.flatMap((entry) =>
				entry.returns.map((row) => ({ id: row.id, orderId: entry.order.id, number: row.code, date: row.returnDate, status: row.status })),
			),
			totals: canSeeMoney
				? {
						contractValue: project.contractValue,
						invoiced: sum(liveInvoices.map((row) => row.invoice.grandTotal)),
						paid: sum(liveInvoices.map((row) => row.invoice.paidTotal)),
						outstanding: sum(liveInvoices.map((row) => row.invoice.outstandingTotal)),
					}
				: null,
		};
	}

	/** Active → closed (warranty stage) once the closing evidence exists. */
	async close(ctx: TProjectContext, id: string): Promise<TProjectSelect> {
		const project = await this.requireActive(ctx, id);
		// DB-3-6: a project may start without a PIC, but not close without one.
		if (!project.picUserId) throw new ProjectPicRequiredError();
		const evidence = await this.repository.listEvidence(id);
		const missing = REQUIRED_EVIDENCE[project.kind].filter((kind) => !evidence.some((file) => file.kind === kind));
		if (missing.length > 0) throw new ProjectEvidenceMissingError([...missing]);
		const closed = await this.repository.transition(id, {
			status: 'closed',
			stage: 'warranty',
			closedBy: ctx.actorUserId,
			closedAt: new Date(),
		});
		if (!closed) throw new ProjectNotActiveError();
		return closed;
	}

	/** Active → cancelled with a reason; the deal can start a new project. */
	async cancel(ctx: TProjectContext, id: string, reason: string): Promise<TProjectSelect> {
		await this.requireActive(ctx, id);
		const cancelled = await this.repository.transition(id, {
			status: 'cancelled',
			cancelledBy: ctx.actorUserId,
			cancelledAt: new Date(),
			cancelReason: reason,
		});
		if (!cancelled) throw new ProjectNotActiveError();
		return cancelled;
	}

	// Tasks ------------------------------------------------------------------

	private taskData(body: TTaskBodyRequest): TTaskData {
		return {
			title: body.title,
			stage: body.stage,
			assigneeUserId: body.assigneeUserId ?? null,
			dueDate: body.dueDate ?? null,
			fieldStartTime: body.fieldStartTime ?? null,
		};
	}

	/** DB-3-6: a task belongs to one of the stages of the project's kind. */
	private assertTaskStage(project: TProjectSelect, stage: ProjectStage) {
		if (!PROJECT_KIND_STAGES[project.kind].includes(stage)) throw new ProjectStageNotForKindError(stage);
	}

	async addTask(ctx: TProjectContext, id: string, body: TTaskBodyRequest): Promise<TTaskSelect> {
		const project = await this.requireActive(ctx, id);
		this.assertTaskStage(project, body.stage);
		await this.assertAssignee(ctx, body.assigneeUserId);
		const task = await this.repository.addTask(id, ctx.actorUserId, this.taskData(body));
		await this.notifyAssigned(ctx, project, task);
		return task;
	}

	async updateTask(ctx: TProjectContext, id: string, taskId: string, body: TTaskBodyRequest): Promise<TTaskSelect> {
		const project = await this.requireActive(ctx, id);
		const current = await this.repository.findTask(id, taskId);
		if (!current) throw new ProjectChildNotFoundError('task');
		if (body.stage !== current.stage) this.assertTaskStage(project, body.stage);
		await this.assertAssignee(ctx, body.assigneeUserId);
		const previousAssignee = current.assigneeUserId;
		const updated = await this.repository.updateTask(taskId, this.taskData(body));
		if (!updated) throw new ProjectChildNotFoundError('task');
		// B-35: only a change of assignee notifies; editing the title or date does not.
		if (updated.assigneeUserId !== previousAssignee) await this.notifyAssigned(ctx, project, updated);
		return updated;
	}

	/**
	 * B-35 (alur lengkap 7): tells the assignee about a task given to them. Not
	 * sent when the caller assigns the task to themselves. Enqueue-only, so a
	 * queue outage never fails the task write.
	 */
	private async notifyAssigned(ctx: TProjectContext, project: TProjectSelect, task: TTaskSelect): Promise<void> {
		if (!task.assigneeUserId || task.assigneeUserId === ctx.actorUserId) return;
		await this.notifications?.notify({
			userIds: [task.assigneeUserId],
			templateCode: 'project.task_assigned',
			variables: { title: task.title, projectCode: project.code, dueDate: task.dueDate ?? '-' },
			sourceType: 'project_task',
			sourceId: task.id,
			metadata: { projectId: project.id },
		});
	}

	/**
	 * B-35: the morning reminder. Every open, assigned task due tomorrow (the
	 * Asia/Jakarta business date) in an active project notifies its assignee.
	 * Runs once a day from the scheduler; a missed run is not made up.
	 */
	async remindDueTasks(today = businessDateOf()): Promise<{ reminded: number }> {
		if (!this.notifications) return { reminded: 0 };
		const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
		const due = await this.repository.openTasksDueOn(tomorrow);
		for (const task of due) {
			await this.notifications.notify({
				userIds: [task.assigneeUserId],
				templateCode: 'project.task_due',
				variables: { title: task.title, projectCode: task.projectCode, dueDate: task.dueDate },
				sourceType: 'project_task_due',
				sourceId: `${task.id}:${task.dueDate}`,
				metadata: { projectId: task.projectId },
			});
		}
		return { reminded: due.length };
	}

	/** Assignees move their own tasks; `task:assign` holders move any task. */
	async setTaskStatus(ctx: TProjectContext, id: string, taskId: string, status: TaskStatus): Promise<TTaskSelect> {
		await this.requireActive(ctx, id);
		const task = await this.repository.findTask(id, taskId);
		if (!task) throw new ProjectChildNotFoundError('task');
		if (!ctx.canAssignTasks && task.assigneeUserId !== ctx.actorUserId) throw new ProjectForbiddenError('task');
		const updated = await this.repository.setTaskStatus(taskId, status, ctx.actorUserId);
		if (!updated) throw new ProjectChildNotFoundError('task');
		return updated;
	}

	async removeTask(ctx: TProjectContext, id: string, taskId: string): Promise<TTaskSelect> {
		await this.requireActive(ctx, id);
		if (!(await this.repository.findTask(id, taskId))) throw new ProjectChildNotFoundError('task');
		const removed = await this.repository.removeTask(taskId, ctx.actorUserId);
		if (!removed) throw new ProjectChildNotFoundError('task');
		return removed;
	}

	// Files ------------------------------------------------------------------

	private async checkFile(file: File) {
		if (file.size === 0) throw new ProjectFileError('empty');
		if (file.size > PROJECT_FILE_MAX_BYTES) throw new ProjectFileError('size');
		const type = sniffProjectFile(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
		if (!type) throw new ProjectFileError('type');
		return type;
	}

	async addEvidence(ctx: TProjectContext, id: string, body: TEvidenceUploadRequest): Promise<TEvidenceSelect> {
		await this.requireActive(ctx, id);
		if (body.taskId && !(await this.repository.findTask(id, body.taskId))) throw new ProjectChildNotFoundError('task');
		const type = await this.checkFile(body.file);
		const storageKey = `projects/${id}/evidence/${crypto.randomUUID()}.${type.ext}`;
		await this.storage.put(storageKey, body.file, type.contentType);
		return this.repository.addEvidence({
			projectId: id,
			taskId: body.taskId ?? null,
			kind: body.kind,
			storageKey,
			fileName: cleanFileName(body.file.name),
			contentType: type.contentType,
			sizeBytes: body.file.size,
			note: body.note?.trim() || null,
			uploadedBy: ctx.actorUserId,
		});
	}

	/** The uploader or a project manager removes (soft) an evidence file. */
	async removeEvidence(ctx: TProjectContext, id: string, evidenceId: string): Promise<TEvidenceSelect> {
		await this.requireActive(ctx, id);
		const evidence = await this.repository.findEvidence(id, evidenceId);
		if (!evidence) throw new ProjectChildNotFoundError('evidence');
		if (!ctx.canManage && evidence.uploadedBy !== ctx.actorUserId) throw new ProjectForbiddenError('evidence');
		const removed = await this.repository.removeEvidence(evidenceId, ctx.actorUserId);
		if (!removed) throw new ProjectChildNotFoundError('evidence');
		return removed;
	}

	// Costs ------------------------------------------------------------------

	async addCost(ctx: TProjectContext, id: string, body: TCostBodyRequest): Promise<TCostSelect> {
		await this.requireActive(ctx, id);
		// B-48: the person must be a live employee (HR contract; logical reference).
		if (body.employeeId && this.employees?.findEmployeeById && !(await this.employees.findEmployeeById(body.employeeId))) {
			throw new ProjectCostEmployeeError();
		}
		// ERP-0146: a cost entry counts against the project budget.
		await this.budgets?.check({ projectId: id, amount: body.amount });
		let receipt: { key: string; name: string; type: string } | null = null;
		if (body.receipt && body.receipt.size > 0) {
			const type = await this.checkFile(body.receipt);
			const key = `projects/${id}/costs/${crypto.randomUUID()}.${type.ext}`;
			await this.storage.put(key, body.receipt, type.contentType);
			receipt = { key, name: cleanFileName(body.receipt.name), type: type.contentType };
		}
		const row = {
			projectId: id,
			category: body.category,
			transportKind: body.category === 'transport' ? (body.transportKind ?? null) : null,
			employeeId: body.employeeId ?? null,
			costDate: body.costDate,
			amount: body.amount,
			description: body.description,
			receiptStorageKey: receipt?.key ?? null,
			receiptFileName: receipt?.name ?? null,
			receiptContentType: receipt?.type ?? null,
			createdBy: ctx.actorUserId,
			paymentSource: body.paymentSource ?? 'employee_claim',
			reference: body.reference?.trim() || null,
		};
		if (!this.transactions || !this.posting) return this.repository.addCost(row);
		const posting = this.posting;
		// ERP-0141 (grill Q42): Dr project COGS (refined by cost category) /
		// Cr the payment source: claims payable for an employee's claim, cash
		// by method for petty cash or bank.
		return this.transactions.run(async (tx: TTx) => {
			const cost = await this.repository.addCost(row, tx);
			const credit =
				row.paymentSource === 'employee_claim'
					? { role: 'claim_payable', debit: 0, credit: cost.amount }
					: {
							role: 'cash_payment',
							discriminatorType: 'payment_method',
							discriminatorValue: row.paymentSource === 'petty_cash' ? 'cash' : 'bank_transfer',
							debit: 0,
							credit: cost.amount,
						};
			const { entry } = await posting.postBusinessEvent(tx, {
				organizationId: ctx.organizationId,
				entryDate: cost.costDate,
				sourceModule: 'project',
				sourceType: 'project_cost',
				sourceId: cost.id,
				idempotencyKey: `project_cost:${cost.id}`,
				eventType: 'project.cost_recorded',
				description: cost.description,
				actorUserId: ctx.actorUserId,
				lines: [
					{
						role: 'project_cogs',
						discriminatorType: 'cost_category',
						discriminatorValue: cost.category,
						debit: cost.amount,
						credit: 0,
						projectId: id,
					},
					credit,
				],
			});
			await this.repository.setCostJournal(cost.id, entry.id, tx);
			return { ...cost, journalEntryId: entry.id };
		});
	}

	async voidCost(ctx: TProjectContext, id: string, costId: string, reason: string): Promise<TCostSelect> {
		await this.requireActive(ctx, id);
		// M09-18: a labor cost belongs to a freelance wage; voiding it here would
		// reverse HR's accrual and leave the wage paid.
		const existing = (await this.repository.listCosts(id)).find((cost) => cost.id === costId);
		if (existing?.category === 'labor') throw new ProjectCostLaborError();
		// M09-19: a travel cost from Finance carries the settlement/claim journal.
		if (existing?.sourceType) throw new ProjectCostFinanceSourceError();
		const posting = this.posting;
		const voided =
			this.transactions && posting
				? await this.transactions.run(async (tx: TTx) => {
						const row = await this.repository.voidCost(id, costId, ctx.actorUserId, reason, tx);
						// ERP-0141: the void reverses the cost's journal (costs recorded before
						// ERP-0141 have none).
						if (row?.journalEntryId) {
							await posting.reverse(tx, ctx.organizationId, row.journalEntryId, ctx.actorUserId, {
								description: `Project cost voided: ${reason}`.slice(0, 500),
							});
						}
						return row;
					})
				: await this.repository.voidCost(id, costId, ctx.actorUserId, reason);
		if (!voided) {
			const exists = (await this.repository.listCosts(id)).some((cost) => cost.id === costId);
			throw exists ? new ProjectCostVoidedError() : new ProjectChildNotFoundError('cost');
		}
		return voided;
	}
}
