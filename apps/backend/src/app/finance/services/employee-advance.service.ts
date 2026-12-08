import { EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN } from '@app/human-resource/constants/di';
import type { ExportedEmployeeService } from '@app/human-resource/services/exported-employee.service';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import { EXPORTED_TASK_SERVICE_TOKEN } from '@app/task/constants/di';
import type { ExportedTaskService } from '@app/task/services/exported-task.service';
import type { TEmployeeAdvanceSelect, TExpenseSettlementSelect } from '@drizzle/schemas/finance.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { decideMakerChecker } from '@shared/approval/maker-checker';
import { businessDateOf } from '@utils/business-date.util';
import { AuditWriter } from '@shared/audit';
import { inject, injectable } from 'tsyringe';
import {
	CHART_OF_ACCOUNT_REPOSITORY_TOKEN,
	EMPLOYEE_ADVANCE_REPOSITORY_TOKEN,
	FINANCE_AUDIT_WRITER_TOKEN,
	FINANCE_NUMBERING_SERVICE_TOKEN,
	POSTING_RULE_SERVICE_TOKEN,
	POSTING_SERVICE_TOKEN,
	TRAVEL_SETTING_SERVICE_TOKEN,
} from '../constants/di';
import type { TOwnDocumentListQuery, TOwnSettlementInput } from '../contracts/travel-setting.contract';
import { TravelNoProjectTaskError, TravelProjectRequiredError } from '../errors/travel.errors';
import type { TravelSettingService } from './travel-setting.service';
import type { IChartOfAccountRepository } from '../contracts/chart-of-account.repository.interface';
import type {
	IEmployeeAdvanceRepository,
	TAdvanceCreate,
	TAdvanceListQuery,
	TOwnAdvanceListQuery,
	TOwnAdvanceRequest,
	TSettlementCreate,
	TSettlementDetail,
} from '../contracts/employee-advance.contract';
import {
	AdvanceNoActiveTaskError,
	AdvanceSameActorError,
	AdvanceStateError,
	AdvanceUnsettledError,
	EmployeeAdvanceNotFoundError,
	ExpenseSettlementNotFoundError,
	SettlementAdvanceError,
} from '../errors/advance.errors';
import { ExpenseClaimAccountError, ExpenseClaimEmployeeError } from '../errors/expense.errors';
import type { FinanceNumberingService } from './finance-numbering.service';
import type { PostingRuleService } from './posting-rule.service';
import type { PostingService } from './posting.service';

/**
 * Who acts: `roles` are the actor's membership roles in the resolved
 * organization (guard-resolved, never client input), used by the K1 rule;
 * `actorEmail` is copied onto the self-approval audit row.
 */
export type TAdvanceContext = {
	organizationId: string;
	actorUserId: string;
	roles?: readonly string[];
	actorEmail?: string | null;
};

const OPEN_SETTLEMENT = ['draft', 'submitted'];

/**
 * Employee advances and their settlements (ERP-0144, M09-7).
 *
 * @remarks
 * Advance: draft -> submitted -> approved -> disbursed (a payment allocation
 * `employee_advance` executes: Dr Uang Muka Karyawan / Cr cash) -> settled
 * once `settled_amount` reaches the amount. Only an employee with an open
 * project task may get one (KL-10), and not while another advance of theirs
 * is disbursed and unsettled (FU12); both are checked on create and submit.
 * Settlement of a disbursed advance: draft -> submitted -> approved in one
 * step (RO5); the `verified` status is no longer produced. Both approvals
 * follow K1: someone other than the requester/submitter, or the owner
 * approving their own, audited with `meta.self_approved` in the approval's
 * transaction (OB9). Settlement approval posts Dr expenses (with the
 * advance's project on every expense line) and PPN input / Cr Uang Muka
 * Karyawan up to the advance's open balance / Cr claims payable for the
 * rest, which a payment allocation `expense_settlement` pays out. Cash the
 * employee hands back is a receipt allocated to the advance.
 *
 * M09-19 (BP-1, BP-3, BP-4): the employee settles from the portal with
 * travel lines (category, receipt photo, limit check with a reason); the
 * approval also records each travel line as a project cost of the employee
 * (payment source `employee_advance`) through the Project contract.
 */
@injectable()
export class EmployeeAdvanceService {
	constructor(
		@inject(EMPLOYEE_ADVANCE_REPOSITORY_TOKEN) private readonly repo: IEmployeeAdvanceRepository,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
		@inject(FINANCE_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<FinanceNumberingService, 'next'>,
		@inject(CHART_OF_ACCOUNT_REPOSITORY_TOKEN) private readonly accounts: Pick<IChartOfAccountRepository, 'findAccountByCode'>,
		@inject(POSTING_RULE_SERVICE_TOKEN) private readonly rules: Pick<PostingRuleService, 'resolveAccountId'>,
		@inject(POSTING_SERVICE_TOKEN) private readonly posting: Pick<PostingService, 'post'>,
		@inject(EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN) private readonly employees: Pick<ExportedEmployeeService, 'findEmployeeById'>,
		/**
		 * KL-10: which of the employee's open-task projects are active; M09-19:
		 * the project costs of travel lines.
		 */
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN)
		private readonly projects: Pick<ProjectLookupService, 'activeProjectsOf'> & Partial<Pick<ProjectLookupService, 'recordTravelCosts'>>,
		/** K1 (OB9): an owner self-approval is audited in the approval's transaction. */
		@inject(FINANCE_AUDIT_WRITER_TOKEN) private readonly audit?: Pick<AuditWriter, 'recordInTx'>,
		/** M09-19: travel lines from the portal (limits, receipts, accounts). */
		@inject(TRAVEL_SETTING_SERVICE_TOKEN) private readonly travel?: Pick<TravelSettingService, 'prepareLines' | 'receiptUrl'>,
		/** KL-10 / M09-19 (ADR-0035): the employee's tasks, through the task module facade. */
		@inject(EXPORTED_TASK_SERVICE_TOKEN)
		private readonly tasks?: Pick<ExportedTaskService, 'activeTaskProjects' | 'hasTaskInProject'>,
	) {}

	/** KL-10: the employee holds an open task in an active project (`projectId` only, when given). */
	private async hasActiveTask(employeeId: string, projectId?: string | null): Promise<boolean> {
		if (!this.tasks) return false;
		const ids = (await this.tasks.activeTaskProjects(employeeId)).filter((id) => !projectId || id === projectId);
		return ids.length > 0 && (await this.projects.activeProjectsOf(ids)).length > 0;
	}

	/**
	 * The employee may hold a new advance: a live, not terminated employee of
	 * the organization whose login has an open task in an active project (in
	 * the advance's project when it names one, KL-10), and who holds no other
	 * disbursed advance that is not settled (FU12).
	 */
	private async assertEligible(
		organizationId: string,
		employeeId: string | null,
		projectId: string | null,
		exceptAdvanceId?: string,
	): Promise<void> {
		const employee = employeeId ? await this.employees.findEmployeeById(employeeId) : null;
		if (!employeeId || !employee || employee.employmentStatus === 'terminated') throw new ExpenseClaimEmployeeError();
		if (employee.organizationId && employee.organizationId !== organizationId) throw new ExpenseClaimEmployeeError();
		if (!(await this.hasActiveTask(employee.id, projectId))) throw new AdvanceNoActiveTaskError();
		const unsettled = await this.repo.findDisbursedAdvanceOfEmployee(organizationId, employeeId, exceptAdvanceId);
		if (unsettled) throw new AdvanceUnsettledError(unsettled.code);
	}

	/** K1: the maker approves their own document only as the owner. */
	private verdict(ctx: TAdvanceContext, makerUserId: string | null) {
		const verdict = decideMakerChecker({ makerUserId, approver: { userId: ctx.actorUserId, roles: ctx.roles ?? [] } });
		if (verdict === 'refused') throw new AdvanceSameActorError();
		return verdict;
	}

	/* ------------------------------- advances ------------------------------- */

	listAdvances(organizationId: string, query: TAdvanceListQuery): Promise<TPaginationResult<TEmployeeAdvanceSelect>> {
		return this.repo.paginateAdvances(organizationId, query);
	}

	async getAdvance(organizationId: string, id: string, tx?: TTx): Promise<TEmployeeAdvanceSelect> {
		const advance = await this.repo.findAdvance(organizationId, id, tx);
		if (!advance) throw new EmployeeAdvanceNotFoundError();
		return advance;
	}

	/**
	 * Creates an advance as a draft, or already submitted when `submit` is set
	 * (the employee portal's one-step request): one insert either way, so a
	 * refused request leaves no draft behind.
	 */
	async createAdvance(
		ctx: TAdvanceContext,
		input: TAdvanceCreate,
		options: { submit?: boolean } = {},
	): Promise<TEmployeeAdvanceSelect> {
		await this.assertEligible(ctx.organizationId, input.employeeId, input.projectId);
		return this.transactions.run(async (tx) => {
			const code = await this.numbering.next('employee_advance', { date: new Date(`${input.requestDate}T12:00:00+07:00`), tx });
			return this.repo.insertAdvance(
				{
					organizationId: ctx.organizationId,
					code,
					employeeId: input.employeeId,
					projectId: input.projectId,
					amount: input.amount,
					settledAmount: 0,
					currencyCode: 'IDR',
					requestDate: input.requestDate,
					purpose: input.purpose,
					status: options.submit ? 'submitted' : 'draft',
					...(options.submit ? { submittedAt: new Date() } : {}),
					requestedBy: ctx.actorUserId,
				},
				tx,
			);
		});
	}

	private async moveAdvance(
		ctx: TAdvanceContext,
		id: string,
		from: string[],
		to: string,
		patch: (advance: TEmployeeAdvanceSelect) => Partial<TEmployeeAdvanceSelect>,
	): Promise<TEmployeeAdvanceSelect> {
		const advance = await this.getAdvance(ctx.organizationId, id);
		if (!from.includes(advance.status)) throw new AdvanceStateError(advance.status, to);
		return (await this.repo.updateAdvance(ctx.organizationId, id, { status: to, ...patch(advance) })) ?? advance;
	}

	/** draft -> submitted; KL-10 and FU12 are checked again (the task may be done by now). */
	async submitAdvance(ctx: TAdvanceContext, id: string) {
		const advance = await this.getAdvance(ctx.organizationId, id);
		if (advance.status !== 'draft') throw new AdvanceStateError(advance.status, 'submitted');
		await this.assertEligible(ctx.organizationId, advance.employeeId, advance.projectId, advance.id);
		return this.moveAdvance(ctx, id, ['draft'], 'submitted', () => ({ submittedAt: new Date() }));
	}

	/**
	 * submitted -> approved under K1 (OB9): someone other than the requester,
	 * or the owner approving their own advance, audited as
	 * `cash_advance.approved` with `meta.self_approved` in the same
	 * transaction. Disbursement stays a payment (RO6).
	 */
	async approveAdvance(ctx: TAdvanceContext, id: string): Promise<TEmployeeAdvanceSelect> {
		const advance = await this.getAdvance(ctx.organizationId, id);
		if (advance.status !== 'submitted') throw new AdvanceStateError(advance.status, 'approved');
		const verdict = this.verdict(ctx, advance.requestedBy);
		return this.transactions.run(async (tx) => {
			const approved =
				(await this.repo.updateAdvance(ctx.organizationId, id, { status: 'approved', approvedBy: ctx.actorUserId, approvedAt: new Date() }, tx)) ??
				advance;
			if (verdict === 'self') {
				await this.audit?.recordInTx(
					{
						actor: { userId: ctx.actorUserId, email: ctx.actorEmail ?? null },
						action: 'cash_advance.approved',
						targetType: 'cash_advance',
						targetId: id,
						organizationId: ctx.organizationId,
						meta: AuditWriter.selfApproved({ code: advance.code }),
					},
					tx,
				);
			}
			return approved;
		});
	}

	/** Rejecting or cancelling before disbursement ends the advance. */
	cancelAdvance(ctx: TAdvanceContext, id: string) {
		return this.moveAdvance(ctx, id, ['draft', 'submitted', 'approved'], 'cancelled', () => ({}));
	}

	/* ------------------------- employee portal (PH-PORTAL) ------------------------- */

	/** The caller's own advances, newest first. */
	listOwnAdvances(
		organizationId: string,
		employeeId: string,
		query: TOwnAdvanceListQuery,
	): Promise<TPaginationResult<TEmployeeAdvanceSelect>> {
		return this.repo.paginateAdvances(organizationId, { sort: 'createdAt', order: 'desc', ...query, employeeId });
	}

	/**
	 * The employee asks for an advance for themself: created and submitted to
	 * the owner in one step (Dafrin 2026-12-01), dated today in Jakarta. KL-10
	 * (an open task in an active project) and FU12 (no unsettled advance) are
	 * the same checks as in the ERP.
	 */
	requestOwnAdvance(ctx: TAdvanceContext, employeeId: string, input: TOwnAdvanceRequest): Promise<TEmployeeAdvanceSelect> {
		return this.createAdvance(
			ctx,
			{ ...input, employeeId, requestDate: businessDateOf() },
			{ submit: true },
		);
	}

	/**
	 * The employee withdraws their own request while the owner has not
	 * approved it yet (Dafrin 2026-12-01); after that only the owner cancels.
	 * Someone else's advance is not found.
	 */
	async cancelOwnAdvance(ctx: TAdvanceContext, employeeId: string, id: string): Promise<TEmployeeAdvanceSelect> {
		const advance = await this.getAdvance(ctx.organizationId, id);
		if (advance.employeeId !== employeeId) throw new EmployeeAdvanceNotFoundError();
		return this.moveAdvance(ctx, id, ['draft', 'submitted'], 'cancelled', () => ({}));
	}

	/* ------------------------------ settlements ------------------------------ */

	listSettlements(organizationId: string, query: TAdvanceListQuery): Promise<TPaginationResult<TExpenseSettlementSelect>> {
		return this.repo.paginateSettlements(organizationId, query);
	}

	async getSettlement(organizationId: string, id: string, tx?: TTx): Promise<TSettlementDetail> {
		const settlement = await this.repo.findSettlement(organizationId, id, tx);
		if (!settlement) throw new ExpenseSettlementNotFoundError();
		const items = await this.repo.listSettlementItems(organizationId, id, tx);
		return {
			...settlement,
			items: items.map((item) => ({ ...item, receiptUrl: this.travel?.receiptUrl(item.receiptStorageKey, item.receiptFileName) ?? null })),
		};
	}

	private async expenseAccountId(organizationId: string, code: string): Promise<string> {
		const account = await this.accounts.findAccountByCode(organizationId, code);
		if (!account || account.accountType !== 'expense' || !account.isActive || !account.isPostable) throw new ExpenseClaimAccountError(code);
		return account.id;
	}

	async createSettlement(ctx: TAdvanceContext, input: TSettlementCreate): Promise<TSettlementDetail> {
		for (const item of input.items) await this.expenseAccountId(ctx.organizationId, item.categoryCode);
		return this.transactions.run(async (tx) => {
			const advance = await this.getAdvance(ctx.organizationId, input.employeeAdvanceId, tx);
			const open = (await this.repo.listSettlementsForAdvance(ctx.organizationId, advance.id, tx)).some((row) =>
				OPEN_SETTLEMENT.includes(row.status),
			);
			if (advance.status !== 'disbursed' || open) throw new SettlementAdvanceError();
			const code = await this.numbering.next('expense_settlement', { date: new Date(`${input.settlementDate}T12:00:00+07:00`), tx });
			const settlement = await this.repo.insertSettlement(
				{
					organizationId: ctx.organizationId,
					code,
					employeeId: advance.employeeId,
					projectId: advance.projectId,
					settlementType: 'advance',
					employeeAdvanceId: advance.id,
					totalAmount: input.items.reduce((sum, item) => sum + item.amount + item.taxAmount, 0),
					currencyCode: 'IDR',
					settlementDate: input.settlementDate,
					status: 'draft',
					notes: input.notes,
				},
				tx,
			);
			await this.repo.insertSettlementItems(
				input.items.map((item) => ({
					organizationId: ctx.organizationId,
					expenseSettlementId: settlement.id,
					expenseDate: item.expenseDate,
					categoryCode: item.categoryCode,
					description: item.description,
					amount: item.amount,
					taxAmount: item.taxAmount,
					currencyCode: 'IDR',
					isAdvanceOffset: true,
					projectId: advance.projectId,
				})),
				tx,
			);
			return this.getSettlement(ctx.organizationId, settlement.id, tx);
		});
	}

	private async moveSettlement(
		ctx: TAdvanceContext,
		id: string,
		from: string[],
		to: string,
		patch: (settlement: TExpenseSettlementSelect) => Partial<TExpenseSettlementSelect>,
	): Promise<TExpenseSettlementSelect> {
		const settlement = await this.repo.findSettlement(ctx.organizationId, id);
		if (!settlement) throw new ExpenseSettlementNotFoundError();
		if (!from.includes(settlement.status)) throw new AdvanceStateError(settlement.status, to);
		return (await this.repo.updateSettlement(ctx.organizationId, id, { status: to, ...patch(settlement) })) ?? settlement;
	}

	submitSettlement(ctx: TAdvanceContext, id: string) {
		return this.moveSettlement(ctx, id, ['draft'], 'submitted', () => ({ submittedBy: ctx.actorUserId, submittedAt: new Date() }));
	}

	rejectSettlement(ctx: TAdvanceContext, id: string) {
		return this.moveSettlement(ctx, id, ['submitted'], 'rejected', () => ({}));
	}

	cancelSettlement(ctx: TAdvanceContext, id: string) {
		return this.moveSettlement(ctx, id, ['draft'], 'cancelled', () => ({}));
	}

	/**
	 * submitted -> approved in one step (RO5): posts the settlement journal
	 * and offsets the advance. K1: the submitter approves only as the owner,
	 * audited as `expense_settlement.approved` with `meta.self_approved`.
	 */
	async approveSettlement(ctx: TAdvanceContext, id: string): Promise<TExpenseSettlementSelect> {
		return this.transactions.run(async (tx) => {
			const settlement = await this.getSettlement(ctx.organizationId, id, tx);
			if (settlement.status !== 'submitted') throw new AdvanceStateError(settlement.status, 'approved');
			const verdict = this.verdict(ctx, settlement.submittedBy);
			if (!settlement.employeeAdvanceId) throw new SettlementAdvanceError();
			const advance = await this.getAdvance(ctx.organizationId, settlement.employeeAdvanceId, tx);
			if (advance.status !== 'disbursed') throw new SettlementAdvanceError();

			const open = advance.amount - advance.settledAmount;
			const offset = Math.min(settlement.totalAmount, open);
			const payable = settlement.totalAmount - offset;
			// M09-19: a portal settlement of an advance without a project names one.
			const projectId = settlement.projectId ?? advance.projectId;
			const role = (name: string) =>
				this.rules.resolveAccountId(ctx.organizationId, { eventType: 'finance.advance_settled', role: name }, tx);
			const party = { partyType: 'employee', partyId: advance.employeeId };
			const byAccount = new Map<string, number>();
			let tax = 0;
			for (const item of settlement.items) {
				const accountId = await this.expenseAccountId(ctx.organizationId, item.categoryCode ?? '');
				byAccount.set(accountId, (byAccount.get(accountId) ?? 0) + item.amount);
				tax += item.taxAmount;
			}
			const lines = [
				...[...byAccount].map(([accountId, amount]) => ({ accountId, debit: amount, credit: 0, projectId })),
				...(tax > 0 ? [{ accountId: await role('vat_input'), debit: tax, credit: 0 }] : []),
				...(offset > 0 ? [{ accountId: await role('employee_advance'), debit: 0, credit: offset, ...party }] : []),
				...(payable > 0 ? [{ accountId: await role('claim_payable'), debit: 0, credit: payable, ...party }] : []),
			].filter((line) => line.debit > 0 || line.credit > 0);
			const { entry } = await this.posting.post(tx, {
				organizationId: ctx.organizationId,
				entryDate: settlement.settlementDate ?? new Date().toISOString().slice(0, 10),
				sourceModule: 'finance',
				sourceType: 'expense_settlement',
				sourceId: settlement.id,
				idempotencyKey: `expense_settlement:${settlement.id}`,
				eventType: 'finance.advance_settled',
				description: `Advance settlement ${settlement.code}`,
				actorUserId: ctx.actorUserId,
				lines,
			});
			const settledAmount = advance.settledAmount + offset;
			await this.repo.updateAdvance(
				ctx.organizationId,
				advance.id,
				{ settledAmount, ...(settledAmount === advance.amount ? { status: 'settled' } : {}) },
				tx,
			);
			// M09-19 (BP-1): every travel line becomes a project cost of the person.
			await this.recordTravelCosts(ctx, settlement, projectId, advance.employeeId, entry.id, tx);
			if (verdict === 'self') {
				await this.audit?.recordInTx(
					{
						actor: { userId: ctx.actorUserId, email: ctx.actorEmail ?? null },
						action: 'expense_settlement.approved',
						targetType: 'expense_settlement',
						targetId: id,
						organizationId: ctx.organizationId,
						meta: AuditWriter.selfApproved({ code: settlement.code, advanceCode: advance.code }),
					},
					tx,
				);
			}
			return (
				(await this.repo.updateSettlement(
					ctx.organizationId,
					id,
					{
						status: 'approved',
						approvedBy: ctx.actorUserId,
						approvedAt: new Date(),
						advanceOffsetAmount: offset,
						payableAmount: payable,
						journalEntryId: entry.id,
					},
					tx,
				)) ?? settlement
			);
		});
	}

	/** M09-19: the travel lines of an approved settlement as project costs (kasbon). */
	private async recordTravelCosts(
		ctx: TAdvanceContext,
		settlement: TSettlementDetail,
		projectId: string | null,
		employeeId: string | null,
		journalEntryId: string,
		tx: TTx,
	): Promise<void> {
		const travel = settlement.items.filter((item) => item.travelCategory);
		if (travel.length === 0 || !projectId) return;
		if (!this.projects.recordTravelCosts) throw new Error('Project contract cannot record travel costs');
		await this.projects.recordTravelCosts(
			travel.map((item) => ({
				projectId,
				category: item.travelCategory!,
				transportKind: item.transportKind,
				employeeId,
				costDate: item.expenseDate ?? settlement.settlementDate ?? new Date().toISOString().slice(0, 10),
				amount: item.amount,
				description: item.description ?? settlement.code,
				receipt: item.receiptStorageKey
					? { storageKey: item.receiptStorageKey, fileName: item.receiptFileName, contentType: item.receiptContentType }
					: null,
				paymentSource: 'employee_advance',
				sourceType: 'expense_settlement',
				reference: settlement.code,
				journalEntryId,
				actorUserId: ctx.actorUserId,
			})),
			tx,
		);
	}

	/* ---------------------- employee portal (M09-19) ---------------------- */

	/** The caller's own settlements, newest first. */
	listOwnSettlements(organizationId: string, employeeId: string, query: TOwnDocumentListQuery): Promise<TPaginationResult<TExpenseSettlementSelect>> {
		return this.repo.paginateSettlements(organizationId, { sort: 'createdAt', order: 'desc', ...query, employeeId });
	}

	/** One of the caller's settlements with its lines; someone else's is not found. */
	async getOwnSettlement(organizationId: string, employeeId: string, id: string): Promise<TSettlementDetail> {
		const settlement = await this.getSettlement(organizationId, id);
		if (settlement.employeeId !== employeeId) throw new ExpenseSettlementNotFoundError();
		return settlement;
	}

	/**
	 * BP-1 (a), BP-3, BP-4: the employee settles their own disbursed advance
	 * from the portal with one line per expense and a receipt photo per line;
	 * created and submitted to the owner in one step, dated today in Jakarta.
	 * The costs go to the advance's project, or to the project the employee
	 * names (one where they hold a task) when the advance named none. A line
	 * over its travel limit needs a reason and is flagged for the owner.
	 */
	async settleOwnAdvance(
		ctx: TAdvanceContext,
		employee: { id: string; userId: string },
		advanceId: string,
		input: TOwnSettlementInput,
		receipts: ReadonlyMap<number, File>,
	): Promise<TSettlementDetail> {
		if (!this.travel) throw new Error('Travel lines are not available');
		const advance = await this.getAdvance(ctx.organizationId, advanceId);
		if (advance.employeeId !== employee.id) throw new EmployeeAdvanceNotFoundError();
		const pending = (await this.repo.listSettlementsForAdvance(ctx.organizationId, advance.id)).some((row) =>
			OPEN_SETTLEMENT.includes(row.status),
		);
		if (advance.status !== 'disbursed' || pending) throw new SettlementAdvanceError();
		const projectId = advance.projectId ?? input.projectId;
		if (!projectId) throw new TravelProjectRequiredError();
		if (!advance.projectId && !(await this.tasks?.hasTaskInProject(employee.id, projectId))) {
			throw new TravelNoProjectTaskError();
		}
		const lines = await this.travel.prepareLines(
			ctx.organizationId,
			'finance.advance_settled',
			input.items,
			receipts,
			`finance/settlements/${advance.id}`,
		);
		const today = businessDateOf();
		return this.transactions.run(async (tx) => {
			// Checked again under the transaction: a second tab may have settled it.
			const open = (await this.repo.listSettlementsForAdvance(ctx.organizationId, advance.id, tx)).some((row) =>
				OPEN_SETTLEMENT.includes(row.status),
			);
			if (open) throw new SettlementAdvanceError();
			const code = await this.numbering.next('expense_settlement', { date: new Date(`${today}T12:00:00+07:00`), tx });
			const settlement = await this.repo.insertSettlement(
				{
					organizationId: ctx.organizationId,
					code,
					employeeId: advance.employeeId,
					projectId,
					settlementType: 'advance',
					employeeAdvanceId: advance.id,
					totalAmount: lines.reduce((sum, line) => sum + line.amount + line.taxAmount, 0),
					currencyCode: 'IDR',
					settlementDate: today,
					status: 'submitted',
					submittedBy: ctx.actorUserId,
					submittedAt: new Date(),
					notes: input.notes,
				},
				tx,
			);
			await this.repo.insertSettlementItems(
				lines.map((line) => ({
					...line,
					organizationId: ctx.organizationId,
					expenseSettlementId: settlement.id,
					currencyCode: 'IDR',
					isAdvanceOffset: true,
					projectId,
				})),
				tx,
			);
			return this.getSettlement(ctx.organizationId, settlement.id, tx);
		});
	}

	/** The employee withdraws their own settlement while the owner has not decided it. */
	async cancelOwnSettlement(ctx: TAdvanceContext, employeeId: string, id: string): Promise<TExpenseSettlementSelect> {
		const settlement = await this.repo.findSettlement(ctx.organizationId, id);
		if (!settlement || settlement.employeeId !== employeeId) throw new ExpenseSettlementNotFoundError();
		return this.moveSettlement(ctx, id, ['draft', 'submitted'], 'cancelled', () => ({}));
	}

	/* --------------------------- payment contract --------------------------- */

	/**
	 * What a payment may still allocate to an advance or a settlement
	 * (ERP-0144): an approved advance is disbursed in full; a disbursed
	 * advance takes back at most its open balance; an approved settlement pays
	 * out at most its unpaid payable.
	 */
	async payable(
		organizationId: string,
		type: 'employee_advance' | 'expense_settlement',
		id: string,
		direction: 'in' | 'out',
		tx?: TTx,
	): Promise<{ outstanding: number; exact: boolean; employeeId: string | null } | null> {
		if (type === 'employee_advance') {
			const advance = await this.repo.findAdvance(organizationId, id, tx);
			if (!advance) return null;
			if (direction === 'out') return advance.status === 'approved' ? { outstanding: advance.amount, exact: true, employeeId: advance.employeeId } : null;
			return advance.status === 'disbursed'
				? { outstanding: advance.amount - advance.settledAmount, exact: false, employeeId: advance.employeeId }
				: null;
		}
		const settlement = await this.repo.findSettlement(organizationId, id, tx);
		if (!settlement || direction !== 'out' || settlement.status !== 'approved') return null;
		const outstanding = settlement.payableAmount - settlement.paidAmount;
		return outstanding > 0 ? { outstanding, exact: false, employeeId: settlement.employeeId } : null;
	}

	/** Applies an executed payment allocation (inside the payment's transaction). */
	async applyPayment(
		organizationId: string,
		type: 'employee_advance' | 'expense_settlement',
		id: string,
		direction: 'in' | 'out',
		amount: number,
		paymentId: string,
		tx: TTx,
	): Promise<void> {
		if (type === 'employee_advance') {
			const advance = await this.getAdvance(organizationId, id, tx);
			if (direction === 'out') {
				await this.repo.updateAdvance(organizationId, id, { status: 'disbursed', disbursedAt: new Date(), paymentId }, tx);
				return;
			}
			const settledAmount = advance.settledAmount + amount;
			await this.repo.updateAdvance(
				organizationId,
				id,
				{ settledAmount, ...(settledAmount === advance.amount ? { status: 'settled' } : {}) },
				tx,
			);
			return;
		}
		const settlement = await this.repo.findSettlement(organizationId, id, tx);
		if (!settlement) throw new ExpenseSettlementNotFoundError();
		const paidAmount = settlement.paidAmount + amount;
		await this.repo.updateSettlement(
			organizationId,
			id,
			{ paidAmount, paymentId, ...(paidAmount === settlement.payableAmount ? { status: 'paid' } : {}) },
			tx,
		);
	}
}
