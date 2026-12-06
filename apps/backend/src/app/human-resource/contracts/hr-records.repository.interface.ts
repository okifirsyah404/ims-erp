import type {
	TAttendanceInsert,
	TAttendanceSelect,
	TEmployeeSelect,
	TEmployeeTaskInsert,
	TEmployeeTaskSelect,
	TLeaveRequestInsert,
	TLeaveRequestSelect,
	TLeaveTypeSelect,
	TOvertimeRequestInsert,
	TOvertimeRequestSelect,
	TEmployeeSalaryRecordInsert,
	TEmployeeSalaryRecordSelect,
	TEmployeeSalaryRecordItemSelect,
} from '@drizzle/schemas/human-resource.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import type { TAttendanceListQuery, THrScope, TLeaveListQuery, TOvertimeListQuery, TTaskListQuery } from './hr-records.contract';

type TNew<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

/**
 * Read port over ERP-0034 `hr.employees` for the M08 records. Every read is
 * limited to the caller's scope.
 */
export interface IHrPeopleRepository {
	findVisible(id: string, scope: THrScope): Promise<TEmployeeSelect | null>;
	/** Employees that can still have records: active, inactive or terminated (not archived). */
	listVisible(scope: THrScope): Promise<TEmployeeSelect[]>;
	findByCodes(codes: string[], scope: THrScope): Promise<TEmployeeSelect[]>;
}

export type TAttendanceUpsert = Omit<TNew<TAttendanceInsert>, 'recordedBy'> & { recordedBy: string | null };

/** Persistence port of `hr.attendance_records`. */
export interface IAttendanceRepository {
	listByDate(date: string): Promise<TAttendanceSelect[]>;
	listBetween(start: string, end: string): Promise<TAttendanceSelect[]>;
	/** Writes one row per (employee, date): inserts or replaces the live one. */
	upsertMany(rows: TAttendanceUpsert[], tx?: TTx): Promise<number>;
	/** Soft deletes the rows a leave request wrote. */
	removeForLeave(leaveRequestId: string, tx: TTx): Promise<number>;
	/** Live rows of the visible employees, newest date first. */
	paginate(query: TAttendanceListQuery, scope: THrScope): Promise<TPaginationResult<TAttendanceSelect>>;
	findById(id: string): Promise<TAttendanceSelect | null>;
	/** The live row of an employee on a date, if any. */
	findByDay(employeeId: string, date: string): Promise<TAttendanceSelect | null>;
	insertOne(row: TAttendanceUpsert): Promise<TAttendanceSelect>;
	updateOne(id: string, data: Partial<TAttendanceUpsert>): Promise<TAttendanceSelect | null>;
	softDelete(id: string): Promise<boolean>;
}

/** Persistence port of leave types, leave requests and overtime. */
export interface ILeaveRepository {
	listTypes(includeInactive: boolean): Promise<TLeaveTypeSelect[]>;
	findType(id: string): Promise<TLeaveTypeSelect | null>;

	paginateLeave(query: TLeaveListQuery, scope: THrScope): Promise<TPaginationResult<TLeaveRequestSelect>>;
	findLeave(id: string): Promise<TLeaveRequestSelect | null>;
	createLeave(data: TNew<TLeaveRequestInsert>): Promise<TLeaveRequestSelect>;
	transitionLeave(
		id: string,
		from: TLeaveRequestSelect['status'][],
		data: Partial<TLeaveRequestInsert>,
		tx?: TTx,
	): Promise<TLeaveRequestSelect | null>;
	/** Days of submitted and approved requests of a type starting in a year. */
	usedDays(employeeId: string, leaveTypeId: string, year: number, excludeId?: string): Promise<{ approved: number; pending: number }>;
	/** Live submitted / approved requests of an employee overlapping a range, other than `excludeId`. */
	overlapping(employeeId: string, start: string, end: string, excludeId?: string): Promise<TLeaveRequestSelect[]>;

	paginateOvertime(query: TOvertimeListQuery, scope: THrScope): Promise<TPaginationResult<TOvertimeRequestSelect>>;
	findOvertime(id: string): Promise<TOvertimeRequestSelect | null>;
	createOvertime(data: TNew<TOvertimeRequestInsert>): Promise<TOvertimeRequestSelect>;
	/** `tx`: P7-3, joins the decision's transaction (the K1 self-approval audit). */
	transitionOvertime(
		id: string,
		from: TOvertimeRequestSelect['status'][],
		data: Partial<TOvertimeRequestInsert>,
		tx?: TTx,
	): Promise<TOvertimeRequestSelect | null>;
	/** Approved overtime hours per employee in a date range. */
	approvedHours(start: string, end: string): Promise<{ employeeId: string; hours: number }[]>;
	/** B-39 (KF-H2): approved overtime requests in a date range, one row per request. */
	approvedOvertime(start: string, end: string): Promise<{ employeeId: string; workDate: string; hours: number }[]>;
	/** B-39 (PG-3): ids of approved leave requests of an unpaid leave type overlapping a range. */
	unpaidLeaveIds(start: string, end: string): Promise<string[]>;
	/** B-39 (PG-1): marks exactly these leave types unpaid and every other one paid. */
	setUnpaidTypes(ids: string[]): Promise<void>;
}

/** Persistence port of `hr.employee_tasks`. */
export interface ITaskRepository {
	paginate(query: TTaskListQuery, scope: THrScope): Promise<TPaginationResult<TEmployeeTaskSelect>>;
	findById(id: string): Promise<TEmployeeTaskSelect | null>;
	create(data: TNew<TEmployeeTaskInsert>): Promise<TEmployeeTaskSelect>;
	update(id: string, data: Partial<TEmployeeTaskInsert>): Promise<TEmployeeTaskSelect | null>;
	softDelete(id: string): Promise<boolean>;
}

/** Persistence port of `hr.salary_summaries`. */
export interface ISalaryRepository {
	listPeriod(period: string, scope: THrScope): Promise<TEmployeeSalaryRecordSelect[]>;
	findById(id: string): Promise<TEmployeeSalaryRecordSelect | null>;
	/** Inserts or replaces the draft of (period, employee); `null` = it is approved. */
	upsertDraft(data: TNew<TEmployeeSalaryRecordInsert>, tx?: TTx): Promise<TEmployeeSalaryRecordSelect | null>;
	removeDraft(id: string): Promise<boolean>;
	/** U-23: the live item lines of these records, in their order. */
	listItems?(recordIds: string[]): Promise<TEmployeeSalaryRecordItemSelect[]>;
	/** U-23: replaces every live line of a record (soft-deletes the old ones). */
	replaceItems?(recordId: string, items: { kind: 'allowance' | 'deduction'; category: string; description: string | null; amount: number }[], actorUserId: string, tx?: TTx): Promise<void>;
	/** Approves every draft of a period; returns the ids it approved (ERP-0122: their payslips). */
	approvePeriod(period: string, actorUserId: string, scope: THrScope, tx?: TTx): Promise<string[]>;
	/** Live records of an employee earlier in the same year as `period` (annual PPh 21, ERP-0138). */
	listEmployeeYear(employeeId: string, period: string, tx?: TTx): Promise<TEmployeeSalaryRecordSelect[]>;
	listByIds(ids: string[], tx?: TTx): Promise<TEmployeeSalaryRecordSelect[]>;
	/** Stamps the payroll journal on approved records (ERP-0138). */
	setJournalEntry(ids: string[], journalEntryId: string, tx?: TTx): Promise<void>;
	/** Approved records of one employee, newest period first (the self-service payslips). */
	listApprovedForEmployee(employeeId: string): Promise<TEmployeeSalaryRecordSelect[]>;
	/** Totals of the latest approved period, company-wide (ERP-0149 forecast run-rate). */
	latestApprovedTotals(): Promise<{ period: string; net: number; pph21: number; bpjsEmployee: number; bpjsCompany: number } | null>;
}
