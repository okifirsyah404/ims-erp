import { FREELANCE_WAGE_LEDGER_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { FreelanceWageLedgerService } from '@app/finance/services/freelance-wage-ledger.service';
import { PAYMENT_SERVICE_TOKEN } from '@app/payment/constants/di';
import type { IPaymentService } from '@app/payment/contracts/payment.service.interface';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import type { TFreelanceWageSelect } from '@drizzle/schemas/human-resource.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { splitEvenly, times } from '@ims-erp/common/money';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { paginationResult } from '@utils/pagination.util';
import { inject, injectable } from 'tsyringe';
import { EMPLOYEE_REPOSITORY_TOKEN, FREELANCE_PAY_SERVICE_TOKEN, FREELANCE_WAGE_REPOSITORY_TOKEN } from '../constants/di';
import type { IEmployeeRepository } from '../contracts/employee.repository.interface';
import type { IFreelanceWageRepository, TFreelanceWagePayBody, TFreelanceWageView } from '../contracts/freelance-wage.contract';
import type { THrContext, THrScope } from '../contracts/hr-records.contract';
import { FreelanceRateError, FreelanceWageError, HrNotFoundError } from '../errors/hr.errors';
import type { FreelancePayService } from './freelance-pay.service';

/** One project's share of a wage (IDR minor units). */
type TShare = { projectId: string; amount: number };

/**
 * Freelance wages (M09-18, KL-4): finance pays a freelancer from the B-45
 * recap and the wage becomes a project cost, not a payslip.
 *
 * @remarks
 * Paying is one transaction: the wage row (and, for a daily freelancer, one
 * row per valid unpaid day), the accrual journal (finance), one labor cost
 * per project (project contract) and the executed disbursement (payment
 * contract, allocation `freelance_wage`). A daily rate is split evenly over
 * the projects checked in that day. Voiding a paid wage reverses the cash
 * movement and the accrual, voids the labor costs and frees the days.
 */
@injectable()
export class FreelanceWageService {
	constructor(
		@inject(FREELANCE_WAGE_REPOSITORY_TOKEN) private readonly wages: IFreelanceWageRepository,
		@inject(EMPLOYEE_REPOSITORY_TOKEN) private readonly employees: Pick<IEmployeeRepository, 'listFreelance'>,
		@inject(FREELANCE_PAY_SERVICE_TOKEN) private readonly recap: Pick<FreelancePayService, 'summary'>,
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN)
		private readonly projects: Pick<ProjectLookupService, 'getProject' | 'recordLaborCosts' | 'voidLaborCosts'>,
		@inject(FREELANCE_WAGE_LEDGER_SERVICE_TOKEN) private readonly ledger: Pick<FreelanceWageLedgerService, 'postAccrual' | 'reverseAccrual'>,
		@inject(PAYMENT_SERVICE_TOKEN) private readonly payments: Pick<IPaymentService, 'payNow' | 'reverseFreelanceWagePayment'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
	) {}

	/** Records and pays one wage; returns it as `paid`. */
	async pay(ctx: THrContext, body: TFreelanceWagePayBody): Promise<TFreelanceWageView> {
		const organizationId = ctx.scope.organizationId;
		const employee = (await this.employees.listFreelance(organizationId)).find((person) => person.id === body.employeeId);
		if (!employee) throw new FreelanceWageError('notFreelance');
		if (employee.freelanceRateType !== body.rateType) throw new FreelanceWageError('rateType');

		let amount: number;
		let shares: TShare[];
		let days: { workDate: string; amount: number; projectCodes: string }[] = [];
		let description: string;
		if (body.rateType === 'daily') {
			const rate = employee.freelanceDailyRate;
			if (!rate) throw new FreelanceRateError();
			const row = (await this.recap.summary(ctx.scope, body.from, body.to)).rows.find((item) => item.employeeId === employee.id);
			const unpaid = (row?.days ?? []).filter((day) => day.reported && !day.paid && day.projectIds.length > 0);
			if (unpaid.length === 0) throw new FreelanceWageError('nothingToPay');
			amount = times(rate, unpaid.length);
			const byProject = new Map<string, number>();
			for (const day of unpaid) {
				splitEvenly(rate, day.projectIds.length).forEach((share, index) => {
					const projectId = day.projectIds[index];
					byProject.set(projectId, (byProject.get(projectId) ?? 0) + share);
				});
			}
			shares = [...byProject.entries()].map(([projectId, share]) => ({ projectId, amount: share }));
			days = unpaid.map((day) => ({ workDate: day.date, amount: rate, projectCodes: day.projects.join(', ') }));
			description = `Upah lepas ${employee.fullName}: ${unpaid.length} hari (${body.from} s.d. ${body.to})`;
		} else {
			if (!(await this.projects.getProject(body.projectId))) throw new FreelanceWageError('project');
			amount = body.amount;
			shares = [{ projectId: body.projectId, amount }];
			description = `Upah borongan ${employee.fullName}: ${body.description}`;
		}

		const wageId = await this.transactions.run(async (tx) => {
			if (body.rateType === 'daily') {
				// The unique index on (employee, date) is the backstop; this gives the readable error.
				const taken = await this.wages.paidDays([employee.id], body.from, body.to, tx);
				if (taken.some((day) => days.some((item) => item.workDate === day.workDate))) throw new FreelanceWageError('alreadyPaid');
			}
			const wage = await this.wages.insert(
				{
					organizationId,
					employeeId: employee.id,
					employeeName: employee.fullName,
					rateType: body.rateType,
					periodFrom: body.rateType === 'daily' ? body.from : null,
					periodTo: body.rateType === 'daily' ? body.to : null,
					validDays: days.length,
					dailyRate: body.rateType === 'daily' ? employee.freelanceDailyRate : null,
					projectId: body.rateType === 'lump_sum' ? body.projectId : null,
					description: body.rateType === 'lump_sum' ? body.description : body.notes,
					amount,
					status: 'recorded',
					createdBy: ctx.actorUserId,
				},
				tx,
			);
			await this.wages.insertDays(
				days.map((day) => ({ freelanceWageId: wage.id, employeeId: employee.id, ...day })),
				tx,
			);
			const journalEntryId = await this.ledger.postAccrual(tx, {
				organizationId,
				actorUserId: ctx.actorUserId,
				wageId: wage.id,
				employeeId: employee.id,
				entryDate: body.paymentDate,
				description,
				shares,
			});
			await this.wages.update(wage.id, { journalEntryId }, tx);
			await this.projects.recordLaborCosts(
				shares.map((share) => ({
					projectId: share.projectId,
					employeeId: employee.id,
					costDate: body.paymentDate,
					amount: share.amount,
					description,
					journalEntryId,
					actorUserId: ctx.actorUserId,
				})),
				tx,
			);
			await this.payments.payNow(
				{ organizationId, actorUserId: ctx.actorUserId },
				{
					paymentType: 'disbursement',
					counterpartyType: 'employee',
					counterpartyId: employee.id,
					amount,
					paymentMethod: body.paymentMethod,
					paymentDate: body.paymentDate,
					cashBankAccountId: body.cashBankAccountId,
					referenceNumber: null,
					notes: body.notes ?? description,
				},
				[{ payableType: 'freelance_wage', payableId: wage.id, amount }],
				tx,
			);
			return wage.id;
		});
		return this.view(organizationId, wageId);
	}

	/** Voids a paid wage with a reason: cash, accrual and project costs are reversed. */
	async void(ctx: THrContext, id: string, reason: string): Promise<TFreelanceWageView> {
		const scopeOrg = ctx.scope.all ? null : ctx.scope.organizationId;
		await this.transactions.run(async (tx: TTx) => {
			const wage = await this.wages.lockById(scopeOrg, id, tx);
			if (!wage) throw new HrNotFoundError('freelanceWage');
			if (wage.status !== 'paid' || !wage.paymentId || !wage.journalEntryId) throw new FreelanceWageError('notPaid');
			const organizationId = wage.organizationId ?? ctx.scope.organizationId;
			const actor = { organizationId, actorUserId: ctx.actorUserId };
			await this.payments.reverseFreelanceWagePayment(actor, wage.paymentId, reason, tx);
			await this.ledger.reverseAccrual(tx, organizationId, wage.journalEntryId, ctx.actorUserId, reason);
			await this.projects.voidLaborCosts(wage.journalEntryId, ctx.actorUserId, reason, tx);
			await this.wages.releaseDays(wage.id, tx);
			await this.wages.update(wage.id, { status: 'void', voidedBy: ctx.actorUserId, voidedAt: new Date(), voidReason: reason }, tx);
		});
		return this.view(scopeOrg, id);
	}

	/** Wages of a recap period, with their days. */
	async list(scope: THrScope, from: string, to: string, employeeId?: string): Promise<TFreelanceWageView[]> {
		const people = await this.employees.listFreelance(scope.organizationId);
		const ids = people.map((person) => person.id).filter((id) => !employeeId || id === employeeId);
		return this.withDays(await this.wages.listForPeriod(ids, from, to));
	}

	/** The caller's own wages in the employee portal (PK-10 shows them), newest first. */
	async mine(employeeId: string, page: number, limit: number): Promise<TPaginationResult<TFreelanceWageView>> {
		const { rows, total } = await this.wages.pageForEmployee(employeeId, page, limit);
		return paginationResult({ page, limit }, total, await this.withDays(rows));
	}

	private async view(organizationId: string | null, id: string): Promise<TFreelanceWageView> {
		const wage = await this.wages.findById(organizationId, id);
		if (!wage) throw new HrNotFoundError('freelanceWage');
		const [view] = await this.withDays([wage]);
		return view;
	}

	private async withDays(rows: TFreelanceWageSelect[]): Promise<TFreelanceWageView[]> {
		const days = await this.wages.daysOf(rows.map((row) => row.id));
		return rows.map((row) => ({
			...row,
			days: days
				.filter((day) => day.freelanceWageId === row.id)
				.map((day) => ({ workDate: day.workDate, amount: day.amount, projectCodes: day.projectCodes })),
		}));
	}
}
