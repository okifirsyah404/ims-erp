import { DOCUMENT_SERVICE_TOKEN } from '@app/document/constants/di';
import type { DocumentService } from '@app/document/services/document.service';
import { decideMakerChecker } from '@shared/approval/maker-checker';
import { AuditWriter } from '@shared/audit';
import { HUMAN_RESOURCE_AUDIT_WRITER_TOKEN } from '../constants/di';
import type { TLeaveRequestSelect, TLeaveTypeSelect, TOvertimeRequestSelect } from '@drizzle/schemas/human-resource.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { inject, injectable } from 'tsyringe';
import { EXPORTED_NOTIFICATION_SERVICE_TOKEN } from '@app/notification/constants/di';
import type { ExportedNotificationService } from '@app/notification/services/exported-notification.service';
import { ATTENDANCE_REPOSITORY_TOKEN, HR_PEOPLE_SERVICE_TOKEN, LEAVE_REPOSITORY_TOKEN, PAYROLL_DEDUCTION_SERVICE_TOKEN, SALARY_PERIOD_SERVICE_TOKEN } from '../constants/di';
import type { PayrollDeductionService } from './payroll-deduction.service';
import type { SalaryPeriodService } from './salary-period.service';
import type { TOvertimeRule } from '../utils/payroll-deduction';
import type { THrScope, TLeaveBody, TLeaveListQuery, TOvertimeInput, TOvertimeListQuery } from '../contracts/hr-records.contract';
import type { IAttendanceRepository, ILeaveRepository } from '../contracts/hr-records.repository.interface';
import { HrNotFoundError, LeaveInvalidError, RequestStateError, SelfDecisionError, FreelanceNotEligibleError } from '../errors/hr.errors';
import { leaveDates, periodRange } from '../utils/hr';
import { type HrPeopleService, personOf, type TPersonRef } from './people.service';

export type { TPersonRef };
/** U-20 (RU-14): one file attached to a leave request (the doctor's letter). */
export type TLeaveAttachment = { documentId: string; fileId: string; fileName: string };

export type TLeaveView = TLeaveRequestSelect & {
	employee: TPersonRef | null;
	leaveType: Pick<TLeaveTypeSelect, 'id' | 'code' | 'name'> | null;
	/** U-20: files attached through the document module; empty without any. */
	attachments: TLeaveAttachment[];
};

/** Where a leave attachment lives in the document module. */
export const LEAVE_DOCUMENT_SOURCE = { module: 'human_resource', sourceType: 'leave_request' } as const;

/** U-20 (RU-14): a sick leave (the type that writes `sick` attendance) needs the doctor's letter. */
export const needsAttachment = (type: Pick<TLeaveTypeSelect, 'attendanceStatus'>) => type.attendanceStatus === 'sick';
export type TOvertimeView = TOvertimeRequestSelect & { employee: TPersonRef | null };
export type TLeaveBalance = {
	leaveType: Pick<TLeaveTypeSelect, 'id' | 'code' | 'name' | 'annualQuotaDays'>;
	year: number;
	approved: number;
	pending: number;
	remaining: number;
};

/**
 * Leave and overtime (M08 stage 1, decisions of 2026-11-07).
 *
 * @remarks
 * HR records requests on the employee's behalf; someone else approves or
 * rejects them. Leave days are the dates of the range except Sundays. A
 * quota type (annual leave, 12 days by default) refuses a request beyond
 * the year's balance, counting pending requests too. Approving a leave
 * writes its days as attendance in the same transaction; cancelling an
 * approved leave removes them.
 */
@injectable()
export class LeaveService {
	constructor(
		@inject(LEAVE_REPOSITORY_TOKEN) private readonly repository: ILeaveRepository,
		@inject(ATTENDANCE_REPOSITORY_TOKEN) private readonly attendance: Pick<IAttendanceRepository, 'upsertMany' | 'removeForLeave'>,
		@inject(HR_PEOPLE_SERVICE_TOKEN) private readonly employees: Pick<HrPeopleService, 'require' | 'requireActive' | 'listVisible'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
		/** Cross-module notification seam; a failure never blocks the decision. */
		@inject(EXPORTED_NOTIFICATION_SERVICE_TOKEN)
		private readonly notifications?: Pick<ExportedNotificationService, 'notify'>,
		/** P7-3 (K1): an owner self-approval is audited in the approval's transaction. */
		@inject(HUMAN_RESOURCE_AUDIT_WRITER_TOKEN)
		private readonly audit?: Pick<AuditWriter, 'recordInTx'>,
		/** U-20 (RU-14): leave attachments live in the document module. */
		@inject(DOCUMENT_SERVICE_TOKEN)
		private readonly documents?: Pick<DocumentService, 'createDraft' | 'listBySource' | 'uploadFile' | 'downloadFile'>,
		/** U-21: the overtime estimate prices with the payroll's own rule and salary period. */
		@inject(PAYROLL_DEDUCTION_SERVICE_TOKEN)
		private readonly payroll?: Pick<PayrollDeductionService, 'estimateOvertime'>,
		@inject(SALARY_PERIOD_SERVICE_TOKEN)
		private readonly salaryPeriods?: Pick<SalaryPeriodService, 'amountsFor'>,
	) {}

	/** K1: the recorder may decide their own request only as the owner. */
	private verdict(recordedBy: string | null, actorUserId: string, roles: readonly string[]) {
		const verdict = decideMakerChecker({ makerUserId: recordedBy, approver: { userId: actorUserId, roles } });
		if (verdict === 'refused') throw new SelfDecisionError();
		return verdict;
	}

	listTypes(includeInactive = false): Promise<TLeaveTypeSelect[]> {
		return this.repository.listTypes(includeInactive);
	}

	/** Names of the visible employees, for list views. */
	private async people(scope: THrScope): Promise<Map<string, TPersonRef>> {
		return new Map((await this.employees.listVisible(scope)).map((employee) => [employee.id, personOf(employee)]));
	}

	private async person(scope: THrScope, employeeId: string): Promise<TPersonRef | null> {
		const employee = await this.employees.require(scope, employeeId).catch(() => null);
		return employee ? personOf(employee) : null;
	}

	private async leaveView(scope: THrScope, row: TLeaveRequestSelect, people?: Map<string, TPersonRef>): Promise<TLeaveView> {
		const [employee, type] = await Promise.all([
			people ? (people.get(row.employeeId) ?? null) : this.person(scope, row.employeeId),
			this.repository.findType(row.leaveTypeId),
		]);
		return { ...row, employee, leaveType: type ? { id: type.id, code: type.code, name: type.name } : null, attachments: await this.attachmentsOf(row.id) };
	}

	/** The files attached to a leave request (U-20). */
	private async attachmentsOf(leaveId: string): Promise<TLeaveAttachment[]> {
		if (!this.documents) return [];
		const documents = await this.documents.listBySource(LEAVE_DOCUMENT_SOURCE.module, LEAVE_DOCUMENT_SOURCE.sourceType, leaveId);
		return documents.flatMap((document) =>
			document.status === 'void' ? [] : document.files.map((file) => ({ documentId: document.id, fileId: file.id, fileName: file.fileName })),
		);
	}

	/**
	 * Attaches one file to a leave request: the first file opens its document
	 * in the document module, later ones join it (U-20, RU-14).
	 */
	private async attach(row: TLeaveRequestSelect, employeeName: string, file: unknown, actorUserId: string, organizationId: string | null): Promise<void> {
		if (!this.documents) throw new Error('The document service is not wired');
		const existing = (await this.documents.listBySource(LEAVE_DOCUMENT_SOURCE.module, LEAVE_DOCUMENT_SOURCE.sourceType, row.id)).find((document) => document.status !== 'void');
		const document =
			existing ??
			(await this.documents.createDraft({
				...LEAVE_DOCUMENT_SOURCE,
				sourceId: row.id,
				documentType: 'leave_attachment',
				title: `Lampiran cuti - ${employeeName} (${row.startDate})`,
				organizationId,
			}));
		await this.documents.uploadFile(document.id, { file }, actorUserId);
	}

	/** Adds a file to a submitted or approved request (U-20). */
	async addAttachment(scope: THrScope, actorUserId: string, id: string, file: unknown): Promise<TLeaveView> {
		const row = await this.requireLeave(scope, id);
		if (row.status !== 'submitted' && row.status !== 'approved') throw new RequestStateError('edit');
		const employee = await this.employees.require(scope, row.employeeId);
		await this.attach(row, employee.fullName, file, actorUserId, employee.organizationId);
		return this.leaveView(scope, row);
	}

	/** A short-lived download link of one attachment (U-20). */
	async attachmentLink(scope: THrScope, actorUserId: string, id: string, fileId: string): Promise<{ url: string; fileName: string; mimeType: string | null }> {
		await this.requireLeave(scope, id);
		const attachment = (await this.attachmentsOf(id)).find((item) => item.fileId === fileId);
		if (!attachment || !this.documents) throw new HrNotFoundError('leave');
		return this.documents.downloadFile(attachment.documentId, fileId, actorUserId);
	}

	// Leave -----------------------------------------------------------------

	async listLeave(scope: THrScope, query: TLeaveListQuery): Promise<TPaginationResult<TLeaveView>> {
		const [result, people] = await Promise.all([this.repository.paginateLeave(query, scope), this.people(scope)]);
		return { meta: result.meta, data: await Promise.all(result.data.map((row) => this.leaveView(scope, row, people))) };
	}

	/** Balances of the quota types for an employee and year. */
	async balances(scope: THrScope, employeeId: string, year: number): Promise<TLeaveBalance[]> {
		await this.employees.require(scope, employeeId);
		const types = (await this.repository.listTypes(false)).filter((type) => type.usesQuota);
		return Promise.all(
			types.map(async (type) => {
				const used = await this.repository.usedDays(employeeId, type.id, year);
				return {
					leaveType: { id: type.id, code: type.code, name: type.name, annualQuotaDays: type.annualQuotaDays },
					year,
					...used,
					remaining: type.annualQuotaDays - used.approved - used.pending,
				};
			}),
		);
	}

	private async assertQuota(type: TLeaveTypeSelect, employeeId: string, startDate: string, days: number, excludeId?: string) {
		if (!type.usesQuota) return;
		const year = Number(startDate.slice(0, 4));
		const used = await this.repository.usedDays(employeeId, type.id, year, excludeId);
		const remaining = type.annualQuotaDays - used.approved - used.pending;
		if (days > remaining) throw new LeaveInvalidError('quota', { remaining: Math.max(0, remaining), requested: days });
	}

	async createLeave(scope: THrScope, actorUserId: string, body: TLeaveBody, file?: unknown): Promise<TLeaveView> {
		const employee = await this.employees.requireActive(scope, body.employeeId);
		// B-45 (KL-3): no leave quota for a freelance employee.
		if (employee.employmentType === 'freelance') throw new FreelanceNotEligibleError('leave');
		const type = await this.repository.findType(body.leaveTypeId);
		if (!type) throw new HrNotFoundError('leaveType');
		if (!type.isActive) throw new LeaveInvalidError('typeInactive');
		if (needsAttachment(type) && !file) throw new LeaveInvalidError('attachmentRequired');
		if (body.endDate < body.startDate) throw new LeaveInvalidError('dates');
		const days = leaveDates(body.startDate, body.endDate).length;
		if (days === 0) throw new LeaveInvalidError('noWorkingDays');
		if ((await this.repository.overlapping(body.employeeId, body.startDate, body.endDate)).length > 0) {
			throw new LeaveInvalidError('overlap');
		}
		await this.assertQuota(type, body.employeeId, body.startDate, days);
		const created = await this.repository.createLeave({ ...body, days, status: 'submitted', recordedBy: actorUserId });
		if (file) {
			try {
				await this.attach(created, employee.fullName, file, actorUserId, employee.organizationId);
			} catch (cause) {
				// No request without the file it was recorded with: cancel it and report the upload error.
				await this.repository.transitionLeave(created.id, ['submitted'], { status: 'cancelled', decidedBy: actorUserId, decidedAt: new Date(), decisionNote: 'Attachment upload failed' });
				throw cause;
			}
		}
		return this.leaveView(scope, created);
	}

	/**
	 * Edits a request that is still `submitted`: the same checks as creation,
	 * with this request left out of the overlap and quota counts.
	 */
	async updateLeave(scope: THrScope, id: string, body: TLeaveBody, file?: unknown, actorUserId = ''): Promise<TLeaveView> {
		const current = await this.requireLeave(scope, id);
		if (current.status !== 'submitted') throw new RequestStateError('edit');
		if (body.employeeId !== current.employeeId) await this.employees.requireActive(scope, body.employeeId);
		const type = await this.repository.findType(body.leaveTypeId);
		if (!type) throw new HrNotFoundError('leaveType');
		if (!type.isActive && type.id !== current.leaveTypeId) throw new LeaveInvalidError('typeInactive');
		if (needsAttachment(type) && !file && (await this.attachmentsOf(id)).length === 0) throw new LeaveInvalidError('attachmentRequired');
		if (body.endDate < body.startDate) throw new LeaveInvalidError('dates');
		const days = leaveDates(body.startDate, body.endDate).length;
		if (days === 0) throw new LeaveInvalidError('noWorkingDays');
		if ((await this.repository.overlapping(body.employeeId, body.startDate, body.endDate, id)).length > 0) {
			throw new LeaveInvalidError('overlap');
		}
		await this.assertQuota(type, body.employeeId, body.startDate, days, id);
		const updated = await this.repository.transitionLeave(id, ['submitted'], { ...body, days });
		if (!updated) throw new RequestStateError('edit');
		if (file) {
			const employee = await this.employees.require(scope, updated.employeeId);
			await this.attach(updated, employee.fullName, file, actorUserId, employee.organizationId);
		}
		return this.leaveView(scope, updated);
	}

	/** The request, if its employee is visible to the caller. */
	private async requireLeave(scope: THrScope, id: string): Promise<TLeaveRequestSelect> {
		const row = await this.repository.findLeave(id);
		if (!row || !(await this.person(scope, row.employeeId))) throw new HrNotFoundError('leave');
		return row;
	}

	/** Approves and writes the attendance days in one transaction. */
	async approveLeave(
		scope: THrScope,
		actorUserId: string,
		id: string,
		note: string | null,
		roles: readonly string[] = [],
		actorEmail: string | null = null,
	): Promise<TLeaveView> {
		const current = await this.requireLeave(scope, id);
		if (current.status !== 'submitted') throw new RequestStateError('decide');
		const verdict = this.verdict(current.recordedBy, actorUserId, roles);
		const type = await this.repository.findType(current.leaveTypeId);
		if (!type) throw new HrNotFoundError('leaveType');
		await this.transactions.run(async (tx) => {
			const approved = await this.repository.transitionLeave(
				id,
				['submitted'],
				{ status: 'approved', decidedBy: actorUserId, decidedAt: new Date(), decisionNote: note },
				tx,
			);
			if (!approved) throw new RequestStateError('decide');
			await this.attendance.upsertMany(
				leaveDates(current.startDate, current.endDate).map((date) => ({
					employeeId: current.employeeId,
					attendanceDate: date,
					status: type.attendanceStatus,
					checkInAt: null,
					checkOutAt: null,
					source: 'leave',
					leaveRequestId: id,
					notes: type.name,
					recordedBy: actorUserId,
				})),
				tx,
			);
			if (verdict === 'self') {
				await this.audit?.recordInTx(
					{
						actor: { userId: actorUserId, email: actorEmail },
						action: 'leave.approved',
						targetType: 'leave_request',
						targetId: id,
						organizationId: scope.organizationId,
						meta: AuditWriter.selfApproved({ employeeId: current.employeeId, startDate: current.startDate, endDate: current.endDate }),
					},
					tx,
				);
			}
		});
		const approved = await this.requireLeave(scope, id);
		await this.notifyDecision(scope, approved, 'leave', 'approved');
		return this.leaveView(scope, approved);
	}

	async rejectLeave(scope: THrScope, actorUserId: string, id: string, note: string | null, roles: readonly string[] = []): Promise<TLeaveView> {
		const current = await this.requireLeave(scope, id);
		this.verdict(current.recordedBy, actorUserId, roles);
		const rejected = await this.repository.transitionLeave(id, ['submitted'], {
			status: 'rejected',
			decidedBy: actorUserId,
			decidedAt: new Date(),
			decisionNote: note,
		});
		if (!rejected) throw new RequestStateError('decide');
		await this.notifyDecision(scope, rejected, 'leave', 'rejected');
		return this.leaveView(scope, rejected);
	}

	/** Cancels a submitted or approved leave; an approved one gives its days back. */
	async cancelLeave(scope: THrScope, actorUserId: string, id: string, note: string | null, options: { requireReason?: boolean } = {}): Promise<TLeaveView> {
		const current = await this.requireLeave(scope, id);
		// U-20 (D34): HR cancelling an approved leave (attendance already written) says why.
		if (options.requireReason && current.status === 'approved' && !note?.trim()) throw new LeaveInvalidError('cancelReasonRequired');
		await this.transactions.run(async (tx) => {
			const cancelled = await this.repository.transitionLeave(
				id,
				['submitted', 'approved'],
				{ status: 'cancelled', decidedBy: actorUserId, decidedAt: new Date(), decisionNote: note },
				tx,
			);
			if (!cancelled) throw new RequestStateError('cancel');
			await this.attendance.removeForLeave(id, tx);
		});
		return this.leaveView(scope, await this.requireLeave(scope, id));
	}

	/**
	 * Tells the employee their request was decided.
	 *
	 * @remarks
	 * Enqueue-only and best-effort: the decision is already committed, and the
	 * notification service swallows its own Redis failures, so a missing notice
	 * can never roll a decision back.
	 */
	private async notifyDecision(
		scope: THrScope,
		row: { id: string; employeeId: string; startDate?: string; endDate?: string; workDate?: string },
		requestType: 'leave' | 'overtime',
		decision: 'approved' | 'rejected',
	): Promise<void> {
		if (!this.notifications) return;
		const employee = await this.employees.require(scope, row.employeeId).catch(() => null);
		if (!employee?.userId) return;
		const period = row.startDate ? `${row.startDate}..${row.endDate ?? row.startDate}` : (row.workDate ?? '-');
		await this.notifications.notify({
			userIds: [employee.userId],
			templateCode: 'hr.leave_decided',
			variables: { requestType, period, decision },
			sourceType: `hr_${requestType}`,
			sourceId: row.id,
		});
	}

	// Overtime ----------------------------------------------------------------

	private async overtimeView(scope: THrScope, row: TOvertimeRequestSelect): Promise<TOvertimeView> {
		return { ...row, employee: await this.person(scope, row.employeeId) };
	}

	async listOvertime(scope: THrScope, query: TOvertimeListQuery): Promise<TPaginationResult<TOvertimeView>> {
		const [result, people] = await Promise.all([this.repository.paginateOvertime(query, scope), this.people(scope)]);
		return { meta: result.meta, data: result.data.map((row) => ({ ...row, employee: people.get(row.employeeId) ?? null })) };
	}

	/** The overtime record, if its employee is visible to the caller. */
	private async requireOvertime(scope: THrScope, id: string): Promise<TOvertimeRequestSelect> {
		const row = await this.repository.findOvertime(id);
		if (!row || !(await this.person(scope, row.employeeId))) throw new HrNotFoundError('overtime');
		return row;
	}

	/** Approved overtime hours per employee in a month (for the salary summary). */
	approvedHours(period: string): Promise<{ employeeId: string; hours: number }[]> {
		const { start, end } = periodRange(period);
		return this.repository.approvedHours(start, end);
	}

	async createOvertime(scope: THrScope, actorUserId: string, body: TOvertimeInput): Promise<TOvertimeView> {
		const employee = await this.employees.requireActive(scope, body.employeeId);
		// B-45 (KL-3): freelance days are paid as freelance days, not overtime.
		if (employee.employmentType === 'freelance') throw new FreelanceNotEligibleError('overtime');
		const created = await this.repository.createOvertime({
			...body,
			startTime: body.startTime ?? null,
			endTime: body.endTime ?? null,
			hours: body.hours.toFixed(2),
			status: 'submitted',
			recordedBy: actorUserId,
		});
		return this.overtimeView(scope, created);
	}

	/**
	 * U-21: the estimated pay of an overtime before it is recorded, with the
	 * rule the payroll applies: hours rounded down to the half hour (RU-15) at
	 * the employee's own rate, the company rate or the PP 35/2021 formula
	 * (RU-16), from the salary period in force on the day.
	 */
	async estimateOvertime(
		scope: THrScope,
		employeeId: string,
		workDate: string,
		hours: number,
	): Promise<{ paidHours: number; pay: number; rule: TOvertimeRule; baseSalary: number; employeeRate: number | null }> {
		await this.employees.require(scope, employeeId);
		const salary = (await this.salaryPeriods?.amountsFor(workDate, workDate))?.get(employeeId);
		const baseSalary = salary?.baseSalary ?? 0;
		const employeeRate = salary?.overtimeHourlyRate ?? null;
		if (!this.payroll) throw new Error('The payroll deduction service is not wired');
		return { ...(await this.payroll.estimateOvertime(hours, baseSalary, employeeRate)), baseSalary, employeeRate };
	}

	/** Edits an overtime record that is still `submitted`. */
	async updateOvertime(scope: THrScope, id: string, body: TOvertimeInput): Promise<TOvertimeView> {
		const current = await this.requireOvertime(scope, id);
		if (current.status !== 'submitted') throw new RequestStateError('edit');
		if (body.employeeId !== current.employeeId) await this.employees.requireActive(scope, body.employeeId);
		const updated = await this.repository.transitionOvertime(id, ['submitted'], { ...body, startTime: body.startTime ?? null, endTime: body.endTime ?? null, hours: body.hours.toFixed(2) });
		if (!updated) throw new RequestStateError('edit');
		return this.overtimeView(scope, updated);
	}

	private async decideOvertime(
		scope: THrScope,
		actorUserId: string,
		id: string,
		status: 'approved' | 'rejected',
		note: string | null,
		roles: readonly string[] = [],
		actorEmail: string | null = null,
	) {
		const current = await this.requireOvertime(scope, id);
		const verdict = this.verdict(current.recordedBy, actorUserId, roles);
		const decided = await this.transactions.run(async (tx) => {
			const row = await this.repository.transitionOvertime(
				id,
				['submitted'],
				{ status, decidedBy: actorUserId, decidedAt: new Date(), decisionNote: note },
				tx,
			);
			if (row && status === 'approved' && verdict === 'self') {
				await this.audit?.recordInTx(
					{
						actor: { userId: actorUserId, email: actorEmail },
						action: 'overtime.approved',
						targetType: 'overtime_request',
						targetId: id,
						organizationId: scope.organizationId,
						meta: AuditWriter.selfApproved({ employeeId: row.employeeId, workDate: row.workDate }),
					},
					tx,
				);
			}
			return row;
		});
		if (!decided) throw new RequestStateError('decide');
		await this.notifyDecision(scope, decided, 'overtime', status);
		return this.overtimeView(scope, decided);
	}

	approveOvertime(scope: THrScope, actorUserId: string, id: string, note: string | null, roles: readonly string[] = [], actorEmail: string | null = null) {
		return this.decideOvertime(scope, actorUserId, id, 'approved', note, roles, actorEmail);
	}

	rejectOvertime(scope: THrScope, actorUserId: string, id: string, note: string | null, roles: readonly string[] = []) {
		return this.decideOvertime(scope, actorUserId, id, 'rejected', note, roles);
	}

	async cancelOvertime(scope: THrScope, actorUserId: string, id: string, note: string | null): Promise<TOvertimeView> {
		await this.requireOvertime(scope, id);
		const cancelled = await this.repository.transitionOvertime(id, ['submitted', 'approved'], {
			status: 'cancelled',
			decidedBy: actorUserId,
			decidedAt: new Date(),
			decisionNote: note,
		});
		if (!cancelled) throw new RequestStateError('cancel');
		return this.overtimeView(scope, cancelled);
	}
}


