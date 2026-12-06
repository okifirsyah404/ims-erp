/**
 * Human resource module schema — owns the `human_resource` Postgres schema
 * (was `hr`).
 *
 * @remarks
 * Employees, their records, salary data (ADR-0024 Q39: salary stays here) and
 * the employee code series. The organization-structure columns are gone with the
 * `organization` schema (Q4). Money is bigint IDR minor units; business dates are
 * Jakarta `date` strings.
 *
 * `schedules` is built since ERP-0118 and `employee_addresses` since ERP-0121;
 * both were target-only before (Q22).
 */
import {
	unixTimestamp,
	unixTimestampNullable,
} from '@drizzle/datatypes/unix-timestamp';
import { createCodeNumberingTable } from '@shared/numbering/table';
import { sql } from 'drizzle-orm';
import {
	type AnyPgColumn,
	bigint,
	boolean,
	check,
	date,
	index,
	integer,
	numeric,
	pgSchema,
	smallint,
	text,
	uniqueIndex,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core';

export const humanResourceSchema = pgSchema('human_resource');

/* ------------------------------------------------------------------------ *
 * Vocabularies
 * ------------------------------------------------------------------------ */

export const EMPLOYMENT_STATUSES = ['active', 'inactive', 'terminated'] as const;
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];

export const EMPLOYMENT_TYPES = [
	'permanent',
	'contract',
	'probation',
	'internship',
	'outsourced',
	/** B-45 (KL-3): field technician paid per day or per job; no leave quota, no monthly salary. */
	'freelance',
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

/** B-45 (KL-1, KL-11): where an employee works by default. */
export const PLACEMENTS = ['office', 'field'] as const;
export type Placement = (typeof PLACEMENTS)[number];

/** B-45 (KL-4): how a freelance employee is paid. */
export const FREELANCE_RATE_TYPES = ['daily', 'lump_sum'] as const;
export type FreelanceRateType = (typeof FREELANCE_RATE_TYPES)[number];

export const WORK_TYPES = ['onsite', 'remote', 'hybrid'] as const;
export type WorkType = (typeof WORK_TYPES)[number];

export const ATTENDANCE_STATUSES = [
	'present',
	'permit',
	'sick',
	'leave',
	'absent',
	'holiday',
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_SOURCES = ['manual', 'import', 'leave', 'self'] as const;
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];

/** Attendance written for an approved leave of a type. */
/**
 * Statuses HR may enter by hand or import (U-17, decision RU-12): every status
 * except `leave`, which only an approved leave request writes, so the leave
 * quota stays right.
 */
export const MANUAL_ATTENDANCE_STATUSES = ['present', 'permit', 'sick', 'absent', 'holiday'] as const;
export type ManualAttendanceStatus = (typeof MANUAL_ATTENDANCE_STATUSES)[number];

export const LEAVE_ATTENDANCE_STATUSES = ['leave', 'sick', 'permit'] as const;
export type LeaveAttendanceStatus =
	(typeof LEAVE_ATTENDANCE_STATUSES)[number];

export const REQUEST_STATUSES = [
	'submitted',
	'approved',
	'rejected',
	'cancelled',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const TASK_STATUSES = ['open', 'done', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const SALARY_STATUSES = ['draft', 'approved'] as const;
export type SalaryStatus = (typeof SALARY_STATUSES)[number];

const id = () =>
	uuid('id')
		.primaryKey()
		.default(sql`uuidv7()`);

const timestamps = {
	createdAt: unixTimestamp('created_at').notNull(),
	updatedAt: unixTimestamp('updated_at')
		.notNull()
		.$onUpdate(() => new Date()),
	deletedAt: unixTimestampNullable('deleted_at'),
};

/* ------------------------------------------------------------------------ *
 * human_resource.employees
 * ------------------------------------------------------------------------ */

/**
 * Employee master.
 *
 * @remarks
 * `organization_id` NULL is a valid company-level employee. `user_id` links the
 * portal login and is not a foreign key; a user is linked to at most one alive
 * employee (partial unique index).
 */
export const employees = humanResourceSchema.table(
	'employees',
	{
		id: id(),
		/** Logical reference to auth.organizations.id — cross-module FK omitted. */
		organizationId: text('organization_id'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		userId: text('user_id'),
		employeeCode: varchar('employee_code', { length: 32 }).notNull(),
		fullName: text('full_name').notNull(),
		nickname: text('nickname'),
		/** National identity number (NIK). */
		nationalId: varchar('national_id', { length: 32 }),
		/** NPWP (ERP-0138); optional. */
		taxId: varchar('tax_id', { length: 32 }),
		/** PTKP status TK/0..K/3 (ERP-0138); NULL counts as TK/0. */
		ptkpStatus: varchar('ptkp_status', { length: 5 }),
		bpjsHealthNumber: varchar('bpjs_health_number', { length: 32 }),
		bpjsEmploymentNumber: varchar('bpjs_employment_number', { length: 32 }),
		email: varchar('email', { length: 320 }),
		phone: varchar('phone', { length: 100 }),
		photoObjectKey: text('photo_object_key'),
		employmentStatus: text('employment_status').notNull().default('active'),
		employmentType: text('employment_type').notNull().default('permanent'),
		workType: text('work_type').notNull().default('onsite'),
		/** B-45 (KL-1): office or field, a default not a limit (KL-7). */
		placement: text('placement').$type<Placement>().notNull().default('office'),
		/** B-45 (KL-4): daily or lump_sum, freelance only. */
		freelanceRateType: text('freelance_rate_type').$type<FreelanceRateType>(),
		/** B-45 (KL-4): IDR minor units per valid day, when paid daily. */
		freelanceDailyRate: bigint('freelance_daily_rate', { mode: 'number' }),
		/** Unix milliseconds, not a business date (shipped that way in ERP-0034). */
		hireDate: unixTimestampNullable('hire_date'),
		terminationDate: unixTimestampNullable('termination_date'),
		/** Internal self-reference within the schema — FK allowed. */
		managerEmployeeId: uuid('manager_employee_id').references(
			(): AnyPgColumn => employees.id,
			{ onDelete: 'set null' },
		),
		...timestamps,
	},
	(table) => [
		uniqueIndex('employees_org_code_uq')
			.on(table.organizationId, table.employeeCode)
			.where(sql`deleted_at IS NULL`),
		uniqueIndex('employees_user_uq')
			.on(table.userId)
			.where(sql`user_id IS NOT NULL AND deleted_at IS NULL`),
		index('employees_manager_employee_id_idx').on(table.managerEmployeeId),
		index('employees_status_idx').on(table.employmentStatus),
		index('employees_national_id_idx').on(table.nationalId),
		index('employees_org_name_idx').on(table.organizationId, table.fullName),
		check(
			'employees_employment_status_check',
			sql`employment_status IN ('active', 'inactive', 'terminated')`,
		),
		check(
			'employees_employment_type_check',
			sql`employment_type IN ('permanent', 'contract', 'probation', 'internship', 'outsourced', 'freelance')`,
		),
		check(
			'employees_work_type_check',
			sql`work_type IN ('onsite', 'remote', 'hybrid')`,
		),
		check('employees_placement_check', sql`placement IN ('office', 'field')`),
		check(
			'employees_freelance_rate_type_check',
			sql`freelance_rate_type IS NULL OR freelance_rate_type IN ('daily', 'lump_sum')`,
		),
		check(
			'employees_freelance_daily_rate_check',
			sql`freelance_daily_rate IS NULL OR freelance_daily_rate >= 0`,
		),
		check(
			'employees_ptkp_status_check',
			sql`ptkp_status IS NULL OR ptkp_status IN ('TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3')`,
		),
		check(
			'employees_termination_check',
			sql`termination_date IS NULL OR hire_date IS NULL OR termination_date >= hire_date`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * human_resource.attendances (was hr.attendance_records)
 * ------------------------------------------------------------------------ */

export const attendances = humanResourceSchema.table(
	'attendances',
	{
		id: id(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		attendanceDate: date('attendance_date').notNull(),
		status: text('status').$type<AttendanceStatus>().notNull(),
		checkInAt: unixTimestampNullable('check_in_at'),
		checkOutAt: unixTimestampNullable('check_out_at'),
		source: text('source')
			.$type<AttendanceSource>()
			.notNull()
			.default('manual'),
		leaveRequestId: uuid('leave_request_id').references(
			() => leaveRequests.id,
			{ onDelete: 'restrict' },
		),
		notes: text('notes'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		recordedBy: text('recorded_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('attendances_day_uq')
			.on(table.employeeId, table.attendanceDate)
			.where(sql`deleted_at IS NULL`),
		index('attendances_date_idx').on(table.attendanceDate),
		index('attendances_leave_request_id_idx').on(table.leaveRequestId),
		// BE-1: default list sort.
		index('attendances_created_at_idx').on(table.createdAt),
		check(
			'attendances_status_check',
			sql`status IN ('present', 'permit', 'sick', 'leave', 'absent', 'holiday')`,
		),
		check('attendances_source_check', sql`source IN ('manual', 'import', 'leave', 'self')`),
		check(
			'attendances_times_check',
			sql`check_out_at IS NULL OR check_in_at IS NULL OR check_out_at >= check_in_at`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * human_resource.leave_types / leave_requests / overtime_requests
 * ------------------------------------------------------------------------ */

export const leaveTypes = humanResourceSchema.table(
	'leave_types',
	{
		id: id(),
		code: varchar('code', { length: 32 }).notNull(),
		name: text('name').notNull(),
		attendanceStatus: text('attendance_status')
			.$type<LeaveAttendanceStatus>()
			.notNull()
			.default('leave'),
		usesQuota: boolean('uses_quota').notNull().default(false),
		annualQuotaDays: integer('annual_quota_days').notNull().default(0),
		/** B-39 (PG-1): `false` = unpaid leave, deducted at the daily rate when switched on. */
		isPaid: boolean('is_paid').notNull().default(true),
		isActive: boolean('is_active').notNull().default(true),
		...timestamps,
	},
	(table) => [
		uniqueIndex('leave_types_code_uq')
			.on(table.code)
			.where(sql`deleted_at IS NULL`),
		check(
			'leave_types_attendance_status_check',
			sql`attendance_status IN ('leave', 'sick', 'permit')`,
		),
		check('leave_types_quota_check', sql`annual_quota_days >= 0`),
	],
);

export const leaveRequests = humanResourceSchema.table(
	'leave_requests',
	{
		id: id(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		leaveTypeId: uuid('leave_type_id')
			.notNull()
			.references(() => leaveTypes.id, { onDelete: 'restrict' }),
		startDate: date('start_date').notNull(),
		endDate: date('end_date').notNull(),
		days: integer('days').notNull(),
		reason: text('reason'),
		status: text('status').$type<RequestStatus>().notNull().default('submitted'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		recordedBy: text('recorded_by'),
		decidedBy: text('decided_by'),
		decidedAt: unixTimestampNullable('decided_at'),
		decisionNote: text('decision_note'),
		...timestamps,
	},
	(table) => [
		index('leave_requests_employee_id_idx').on(table.employeeId),
		index('leave_requests_status_idx').on(table.status),
		// BE-1: default list sort, plus the start date a user sorts by.
		index('leave_requests_created_at_idx').on(table.createdAt),
		index('leave_requests_start_date_idx').on(table.startDate),
		check(
			'leave_requests_status_check',
			sql`status IN ('submitted', 'approved', 'rejected', 'cancelled')`,
		),
		check('leave_requests_dates_check', sql`end_date >= start_date`),
		check('leave_requests_days_check', sql`days > 0`),
	],
);

export const overtimeRequests = humanResourceSchema.table(
	'overtime_requests',
	{
		id: id(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		workDate: date('work_date').notNull(),
		/** U-21 (RU-15): start and end `HH:MM` (Asia/Jakarta); null on hours-only requests. */
		startTime: varchar('start_time', { length: 5 }),
		endTime: varchar('end_time', { length: 5 }),
		hours: numeric('hours', { precision: 5, scale: 2 }).notNull(),
		reason: text('reason'),
		status: text('status').$type<RequestStatus>().notNull().default('submitted'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		recordedBy: text('recorded_by'),
		decidedBy: text('decided_by'),
		decidedAt: unixTimestampNullable('decided_at'),
		decisionNote: text('decision_note'),
		...timestamps,
	},
	(table) => [
		index('overtime_requests_employee_id_idx').on(table.employeeId),
		index('overtime_requests_work_date_idx').on(table.workDate),
		// BE-1: default list sort.
		index('overtime_requests_created_at_idx').on(table.createdAt),
		check(
			'overtime_requests_status_check',
			sql`status IN ('submitted', 'approved', 'rejected', 'cancelled')`,
		),
		check('overtime_requests_hours_check', sql`hours > 0 AND hours <= 24`),
		check('overtime_requests_times_check', sql`(start_time IS NULL) = (end_time IS NULL)`),
	],
);

/* ------------------------------------------------------------------------ *
 * human_resource.employee_tasks
 * ------------------------------------------------------------------------ */

export const employeeTasks = humanResourceSchema.table(
	'employee_tasks',
	{
		id: id(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		title: varchar('title', { length: 200 }).notNull(),
		description: text('description'),
		dueDate: date('due_date'),
		status: text('status').$type<TaskStatus>().notNull().default('open'),
		doneAt: unixTimestampNullable('done_at'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		index('employee_tasks_employee_id_idx').on(table.employeeId),
		index('employee_tasks_status_idx').on(table.status),
		// BE-1: default list sort, plus the due date a user sorts by.
		index('employee_tasks_created_at_idx').on(table.createdAt),
		index('employee_tasks_due_date_idx').on(table.dueDate),
		check(
			'employee_tasks_status_check',
			sql`status IN ('open', 'done', 'cancelled')`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * human_resource.employee_addresses (ERP-0121)
 * ------------------------------------------------------------------------ */

export const EMPLOYEE_ADDRESS_KINDS = ['residence', 'current', 'birth', 'other'] as const;
export type EmployeeAddressKind = (typeof EMPLOYEE_ADDRESS_KINDS)[number];

/**
 * Address of an employee (ADR-0024 Q10 address contract: only `village_id`
 * is stored; district, regency and province come from the location module).
 * The residence address is entered on the invitation claim form.
 */
export const employeeAddresses = humanResourceSchema.table(
	'employee_addresses',
	{
		id: id(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		kind: text('kind').$type<EmployeeAddressKind>().notNull().default('residence'),
		addressLine: text('address_line').notNull(),
		/** Logical reference to location.villages.id — cross-module FK omitted. */
		villageId: uuid('village_id'),
		postalCode: varchar('postal_code', { length: 10 }),
		isPrimary: boolean('is_primary').notNull().default(false),
		...timestamps,
	},
	(table) => [
		index('employee_addresses_employee_id_idx').on(table.employeeId),
		uniqueIndex('employee_addresses_primary_uq')
			.on(table.employeeId)
			.where(sql`is_primary AND deleted_at IS NULL`),
		check('employee_addresses_kind_check', sql`kind IN ('residence', 'current', 'birth', 'other')`),
	],
);

/* ------------------------------------------------------------------------ *
 * human_resource.schedules (ERP-0118)
 * ------------------------------------------------------------------------ */

/**
 * Work shift of one employee on one date (ADR-0024 Q20).
 *
 * @remarks
 * Entered per cell or filled from a weekly pattern by HR. A day off has no
 * times; a working day has both, and an end earlier than the start is an
 * overnight shift. One live row per employee and date.
 */
export const schedules = humanResourceSchema.table(
	'schedules',
	{
		id: id(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		workDate: date('work_date').notNull(),
		shiftStart: varchar('shift_start', { length: 5 }),
		shiftEnd: varchar('shift_end', { length: 5 }),
		shiftLabel: text('shift_label'),
		isDayOff: boolean('is_day_off').notNull().default(false),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('schedules_employee_date_uq')
			.on(table.employeeId, table.workDate)
			.where(sql`deleted_at IS NULL`),
		index('schedules_work_date_idx').on(table.workDate),
		check(
			'schedules_shift_check',
			sql`(is_day_off AND shift_start IS NULL AND shift_end IS NULL) OR (NOT is_day_off AND shift_start IS NOT NULL AND shift_end IS NOT NULL)`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * human_resource.employee_salaries
 * ------------------------------------------------------------------------ */

/**
 * Effective dated salary agreement of an employee (ADR-0024 Q39).
 *
 * @remarks
 * Base salary and fixed allowances per period. A new period closes the
 * previous one; only the active period is edited and only the latest is
 * deleted. The salary bank account moved to `finance.cash_bank_accounts`
 * (`employee_id`, ERP-0119).
 */
export const employeeSalaries = humanResourceSchema.table(
	'employee_salaries',
	{
		id: id(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'cascade' }),
		baseSalary: bigint('base_salary', { mode: 'number' }).notNull().default(0),
		fixedAllowances: bigint('fixed_allowances', { mode: 'number' })
			.notNull()
			.default(0),
		/** U-21 (RU-16): the employee's own overtime rate per hour (IDR minor); null = company rate or formula. */
		overtimeHourlyRate: bigint('overtime_hourly_rate', { mode: 'number' }),
		currencyCode: varchar('currency_code', { length: 3 })
			.notNull()
			.default('IDR'),
		effectiveFrom: date('effective_from').notNull(),
		effectiveTo: date('effective_to'),
		isActive: boolean('is_active').notNull().default(true),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('employee_salaries_period_uq')
			.on(table.employeeId, table.effectiveFrom)
			.where(sql`deleted_at IS NULL`),
		index('employee_salaries_employee_id_idx').on(table.employeeId),
		check('employee_salaries_base_check', sql`base_salary >= 0`),
		check('employee_salaries_allowances_check', sql`fixed_allowances >= 0`),
		check('employee_salaries_overtime_rate_check', sql`overtime_hourly_rate IS NULL OR overtime_hourly_rate >= 0`),
		check(
			'employee_salaries_range_check',
			sql`effective_to IS NULL OR effective_to >= effective_from`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * human_resource.employee_salary_records (was hr.salary_summaries)
 * ------------------------------------------------------------------------ */

export const employeeSalaryRecords = humanResourceSchema.table(
	'employee_salary_records',
	{
		id: id(),
		/** `YYYY-MM`. */
		period: varchar('period', { length: 7 }).notNull(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		employeeName: text('employee_name').notNull(),
		baseSalary: bigint('base_salary', { mode: 'number' }).notNull().default(0),
		allowances: bigint('allowances', { mode: 'number' }).notNull().default(0),
		overtimePay: bigint('overtime_pay', { mode: 'number' })
			.notNull()
			.default(0),
		bonus: bigint('bonus', { mode: 'number' }).notNull().default(0),
		/** Total deductions: the four attendance deductions plus any other deduction (B-39). */
		deductions: bigint('deductions', { mode: 'number' }).notNull().default(0),
		/** B-39 (PG-3): attendance deductions, each part of `deductions`. */
		absenceDeduction: bigint('absence_deduction', { mode: 'number' }).notNull().default(0),
		unpaidLeaveDeduction: bigint('unpaid_leave_deduction', { mode: 'number' }).notNull().default(0),
		lateDeduction: bigint('late_deduction', { mode: 'number' }).notNull().default(0),
		prorateDeduction: bigint('prorate_deduction', { mode: 'number' }).notNull().default(0),
		/** B-39 (PG-2): scheduled working days of the month. */
		workingDays: integer('working_days').notNull().default(0),
		absentDays: integer('absent_days').notNull().default(0),
		unpaidLeaveDays: integer('unpaid_leave_days').notNull().default(0),
		lateCount: integer('late_count').notNull().default(0),
		/** B-39 (PG-6): days with a verified project site check-in. */
		fieldDays: integer('field_days').notNull().default(0),
		/** B-39 (KF-H2): approved overtime hours behind `overtime_pay`. */
		overtimeHours: numeric('overtime_hours', { precision: 6, scale: 2 }).notNull().default('0'),
		/** PPh 21 withheld (ERP-0138); negative only on an annual refund. */
		pph21Amount: bigint('pph21_amount', { mode: 'number' }).notNull().default(0),
		bpjsEmployeeAmount: bigint('bpjs_employee_amount', { mode: 'number' }).notNull().default(0),
		bpjsCompanyAmount: bigint('bpjs_company_amount', { mode: 'number' }).notNull().default(0),
		pensionEmployeeAmount: bigint('pension_employee_amount', { mode: 'number' }).notNull().default(0),
		taxableGross: bigint('taxable_gross', { mode: 'number' }).notNull().default(0),
		ptkpStatus: varchar('ptkp_status', { length: 5 }),
		terRate: numeric('ter_rate', { precision: 7, scale: 4 }),
		taxMethod: text('tax_method').$type<'ter' | 'annual'>(),
		/** Logical reference to finance.journal_entries.id — cross-module FK omitted. */
		journalEntryId: uuid('journal_entry_id'),
		netPay: bigint('net_pay', { mode: 'number' }).notNull(),
		notes: text('notes'),
		status: text('status').$type<SalaryStatus>().notNull().default('draft'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		approvedBy: text('approved_by'),
		approvedAt: unixTimestampNullable('approved_at'),
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('employee_salary_records_period_uq')
			.on(table.period, table.employeeId)
			.where(sql`deleted_at IS NULL`),
		index('employee_salary_records_period_idx').on(table.period),
		index('employee_salary_records_employee_id_idx').on(table.employeeId),
		check(
			'employee_salary_records_status_check',
			sql`status IN ('draft', 'approved')`,
		),
		check(
			'employee_salary_records_amounts_check',
			sql`base_salary >= 0 AND allowances >= 0 AND overtime_pay >= 0 AND bonus >= 0 AND deductions >= 0`,
		),
		check(
			'employee_salary_records_attendance_deductions_check',
			sql`absence_deduction >= 0 AND unpaid_leave_deduction >= 0 AND late_deduction >= 0 AND prorate_deduction >= 0`,
		),
		check(
			'employee_salary_records_deductions_total_check',
			sql`deductions >= absence_deduction + unpaid_leave_deduction + late_deduction + prorate_deduction`,
		),
		check(
			'employee_salary_records_attendance_counts_check',
			sql`working_days >= 0 AND absent_days >= 0 AND unpaid_leave_days >= 0 AND late_count >= 0 AND field_days >= 0 AND overtime_hours >= 0`,
		),
		check(
			'employee_salary_records_net_check',
			sql`net_pay = base_salary + allowances + overtime_pay + bonus - deductions - pph21_amount - bpjs_employee_amount`,
		),
		check(
			'employee_salary_records_statutory_check',
			sql`bpjs_employee_amount >= 0 AND bpjs_company_amount >= 0 AND pension_employee_amount >= 0 AND taxable_gross >= 0`,
		),
		check(
			'employee_salary_records_tax_method_check',
			sql`tax_method IS NULL OR tax_method IN ('ter', 'annual')`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * human_resource.employee_salary_record_items (U-23, RU-18)
 * ------------------------------------------------------------------------ */

export const SALARY_ITEM_KINDS = ['allowance', 'deduction'] as const;
export type SalaryItemKind = (typeof SALARY_ITEM_KINDS)[number];
export const SALARY_ALLOWANCE_CATEGORIES = ['transport', 'meal', 'position', 'other'] as const;
export const SALARY_DEDUCTION_CATEGORIES = ['cash_advance', 'fine', 'loan', 'uniform_tools', 'other'] as const;

/** One itemised allowance or other deduction of a salary record, printed on the payslip. */
export const employeeSalaryRecordItems = humanResourceSchema.table(
	'employee_salary_record_items',
	{
		id: id(),
		salaryRecordId: uuid('salary_record_id')
			.notNull()
			.references(() => employeeSalaryRecords.id, { onDelete: 'cascade' }),
		kind: text('kind').$type<SalaryItemKind>().notNull(),
		category: text('category').notNull(),
		description: text('description'),
		amount: bigint('amount', { mode: 'number' }).notNull(),
		position: integer('position').notNull().default(0),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		index('employee_salary_record_items_record_idx').on(table.salaryRecordId),
		check('employee_salary_record_items_kind_check', sql`kind IN ('allowance', 'deduction')`),
		check(
			'employee_salary_record_items_category_check',
			sql`(kind = 'allowance' AND category IN ('transport', 'meal', 'position', 'other')) OR (kind = 'deduction' AND category IN ('cash_advance', 'fine', 'loan', 'uniform_tools', 'other'))`,
		),
		check('employee_salary_record_items_amount_check', sql`amount > 0`),
	],
);

export type TEmployeeSalaryRecordItemSelect = typeof employeeSalaryRecordItems.$inferSelect;
export type TEmployeeSalaryRecordItemInsert = typeof employeeSalaryRecordItems.$inferInsert;

/* ------------------------------------------------------------------------ *
 * human_resource.freelance_wages / freelance_wage_days (M09-18)
 * ------------------------------------------------------------------------ */

/** M09-18 (KL-4): a freelance wage is accrued and paid in one action, or voided. */
export const FREELANCE_WAGE_STATUSES = ['recorded', 'paid', 'void'] as const;
export type FreelanceWageStatus = (typeof FREELANCE_WAGE_STATUSES)[number];

/**
 * M09-18 (KL-4): a freelance wage finance pays from the B-45 recap, booked
 * as a project cost (not a payslip). Daily: rate × valid days of a period;
 * lump sum: one job of one project. Corrected by voiding, never deleted.
 */
export const freelanceWages = humanResourceSchema.table(
	'freelance_wages',
	{
		id: id(),
		/** Logical reference to auth.organizations.id — cross-module FK omitted. */
		organizationId: text('organization_id'),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		employeeName: text('employee_name').notNull(),
		rateType: text('rate_type').$type<FreelanceRateType>().notNull(),
		periodFrom: date('period_from'),
		periodTo: date('period_to'),
		validDays: integer('valid_days').notNull().default(0),
		dailyRate: bigint('daily_rate', { mode: 'number' }),
		/** Logical reference to project.projects.id — cross-module FK omitted (lump sum only). */
		projectId: uuid('project_id'),
		description: varchar('description', { length: 300 }),
		amount: bigint('amount', { mode: 'number' }).notNull(),
		status: text('status').$type<FreelanceWageStatus>().notNull().default('recorded'),
		/** Logical reference to finance.journal_entries.id — the accrual journal. */
		journalEntryId: uuid('journal_entry_id'),
		/** Logical reference to payment.payments.id — the disbursement that paid it. */
		paymentId: uuid('payment_id'),
		paidAt: unixTimestampNullable('paid_at'),
		/** Logical reference to auth.users.id. */
		voidedBy: text('voided_by'),
		voidedAt: unixTimestampNullable('voided_at'),
		voidReason: text('void_reason'),
		/** Logical reference to auth.users.id. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		index('freelance_wages_employee_id_idx').on(table.employeeId),
		index('freelance_wages_org_status_idx').on(table.organizationId, table.status),
		check('freelance_wages_rate_type_check', sql`rate_type IN ('daily', 'lump_sum')`),
		check('freelance_wages_status_check', sql`status IN ('recorded', 'paid', 'void')`),
		check('freelance_wages_amount_check', sql`amount > 0`),
		check('freelance_wages_valid_days_check', sql`valid_days >= 0`),
		check(
			'freelance_wages_shape_check',
			sql`(rate_type = 'daily' AND period_from IS NOT NULL AND period_to IS NOT NULL AND period_to >= period_from AND daily_rate IS NOT NULL AND daily_rate > 0 AND valid_days > 0) OR (rate_type = 'lump_sum' AND project_id IS NOT NULL AND description IS NOT NULL)`,
		),
		check('freelance_wages_void_check', sql`status <> 'void' OR voided_at IS NOT NULL`),
	],
);

/** M09-18: one valid day a daily wage paid; a live day is never paid twice. */
export const freelanceWageDays = humanResourceSchema.table(
	'freelance_wage_days',
	{
		id: id(),
		freelanceWageId: uuid('freelance_wage_id')
			.notNull()
			.references(() => freelanceWages.id, { onDelete: 'restrict' }),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		workDate: date('work_date').notNull(),
		amount: bigint('amount', { mode: 'number' }).notNull(),
		/** Comma-separated project codes of that day (snapshot). */
		projectCodes: text('project_codes').notNull(),
		...timestamps,
	},
	(table) => [
		uniqueIndex('freelance_wage_days_employee_date_uq')
			.on(table.employeeId, table.workDate)
			.where(sql`deleted_at IS NULL`),
		index('freelance_wage_days_wage_id_idx').on(table.freelanceWageId),
		check('freelance_wage_days_amount_check', sql`amount > 0`),
	],
);

export type TFreelanceWageSelect = typeof freelanceWages.$inferSelect;
export type TFreelanceWageInsert = typeof freelanceWages.$inferInsert;
export type TFreelanceWageDaySelect = typeof freelanceWageDays.$inferSelect;
export type TFreelanceWageDayInsert = typeof freelanceWageDays.$inferInsert;

/* ------------------------------------------------------------------------ *
 * human_resource.work_reports / work_report_photos / work_report_reviews (B-44)
 * ------------------------------------------------------------------------ */

/** B-44 (LK-4): the period a work report review covers. */
export const WORK_REPORT_PERIOD_TYPES = ['week', 'month'] as const;
export type WorkReportPeriodType = (typeof WORK_REPORT_PERIOD_TYPES)[number];

/** B-44 (LK-1 to LK-3): one daily work report per employee and date. */
export const workReports = humanResourceSchema.table(
	'work_reports',
	{
		id: id(),
		/** Logical reference to auth.organizations.id — cross-module FK omitted. */
		organizationId: text('organization_id'),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		reportDate: date('report_date').notNull(),
		workDone: text('work_done').notNull(),
		/** Logical reference to project.projects.id — cross-module FK omitted. */
		projectId: uuid('project_id'),
		/** Logical reference to project.tasks.id — cross-module FK omitted. */
		taskId: uuid('task_id'),
		hoursWorked: numeric('hours_worked', { precision: 5, scale: 2 }).notNull().default('0'),
		obstacles: text('obstacles'),
		planTomorrow: text('plan_tomorrow'),
		submittedAt: unixTimestamp('submitted_at').notNull(),
		isLate: boolean('is_late').notNull().default(false),
		/** Logical reference to auth.users.id. */
		recordedBy: text('recorded_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('work_reports_employee_date_uq')
			.on(table.employeeId, table.reportDate)
			.where(sql`deleted_at IS NULL`),
		index('work_reports_report_date_idx').on(table.reportDate),
		index('work_reports_project_id_idx').on(table.projectId),
		check('work_reports_hours_check', sql`hours_worked >= 0 AND hours_worked <= 24`),
	],
);

/** B-44 (LK-2): photo evidence of a daily report (at most 5 live). */
export const workReportPhotos = humanResourceSchema.table(
	'work_report_photos',
	{
		id: id(),
		workReportId: uuid('work_report_id')
			.notNull()
			.references(() => workReports.id, { onDelete: 'restrict' }),
		storageKey: text('storage_key').notNull(),
		fileName: varchar('file_name', { length: 200 }).notNull(),
		contentType: varchar('content_type', { length: 100 }).notNull(),
		sizeBytes: integer('size_bytes').notNull(),
		...timestamps,
	},
	(table) => [
		index('work_report_photos_report_id_idx').on(table.workReportId),
		check('work_report_photos_size_check', sql`size_bytes > 0`),
	],
);

/** B-44 (LK-4 to LK-6): a weekly or monthly report: the employee's summary and the owner's scores. */
export const workReportReviews = humanResourceSchema.table(
	'work_report_reviews',
	{
		id: id(),
		/** Logical reference to auth.organizations.id — cross-module FK omitted. */
		organizationId: text('organization_id'),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, { onDelete: 'restrict' }),
		periodType: text('period_type').$type<WorkReportPeriodType>().notNull(),
		periodStart: date('period_start').notNull(),
		periodEnd: date('period_end').notNull(),
		employeeSummary: text('employee_summary'),
		employeePlan: text('employee_plan'),
		scoreAttendance: smallint('score_attendance'),
		scoreTimeliness: smallint('score_timeliness'),
		scoreQuality: smallint('score_quality'),
		scoreCompleteness: smallint('score_completeness'),
		reviewerComment: text('reviewer_comment'),
		/** Logical reference to auth.users.id; only the owner reviews (LK-5). */
		reviewedBy: text('reviewed_by'),
		reviewedAt: unixTimestampNullable('reviewed_at'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('work_report_reviews_period_uq')
			.on(table.employeeId, table.periodType, table.periodStart)
			.where(sql`deleted_at IS NULL`),
		check('work_report_reviews_period_type_check', sql`period_type IN ('week', 'month')`),
		check('work_report_reviews_period_check', sql`period_end >= period_start`),
		check('work_report_reviews_score_attendance_check', sql`score_attendance IS NULL OR score_attendance BETWEEN 1 AND 5`),
		check('work_report_reviews_score_timeliness_check', sql`score_timeliness IS NULL OR score_timeliness BETWEEN 1 AND 5`),
		check('work_report_reviews_score_quality_check', sql`score_quality IS NULL OR score_quality BETWEEN 1 AND 5`),
		check('work_report_reviews_score_completeness_check', sql`score_completeness IS NULL OR score_completeness BETWEEN 1 AND 5`),
	],
);

export type TWorkReportSelect = typeof workReports.$inferSelect;
export type TWorkReportInsert = typeof workReports.$inferInsert;
export type TWorkReportPhotoSelect = typeof workReportPhotos.$inferSelect;
export type TWorkReportReviewSelect = typeof workReportReviews.$inferSelect;
export type TWorkReportReviewInsert = typeof workReportReviews.$inferInsert;

/* ------------------------------------------------------------------------ *
 * human_resource.settings / code_numberings
 * ------------------------------------------------------------------------ */

export const humanResourceSettings = humanResourceSchema.table(
	'settings',
	{
		id: id(),
		settingGroup: text('setting_group').notNull(),
		settingKey: text('setting_key').notNull(),
		settingValue: text('setting_value'),
		valueType: text('value_type').notNull().default('string'),
		description: text('description'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		updatedBy: text('updated_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('human_resource_settings_scope_uq')
			.on(table.settingGroup, table.settingKey)
			.where(sql`deleted_at IS NULL`),
		check(
			'human_resource_settings_value_type_check',
			sql`value_type IN ('string', 'number', 'boolean', 'json', 'date')`,
		),
	],
);

export const humanResourceCodeNumberings =
	createCodeNumberingTable(humanResourceSchema);

export type TEmployeeSelect = typeof employees.$inferSelect;
export type TEmployeeInsert = typeof employees.$inferInsert;
export type TAttendanceSelect = typeof attendances.$inferSelect;
export type TAttendanceInsert = typeof attendances.$inferInsert;
export type TLeaveTypeSelect = typeof leaveTypes.$inferSelect;
export type TLeaveTypeInsert = typeof leaveTypes.$inferInsert;
export type TLeaveRequestSelect = typeof leaveRequests.$inferSelect;
export type TLeaveRequestInsert = typeof leaveRequests.$inferInsert;
export type TOvertimeRequestSelect = typeof overtimeRequests.$inferSelect;
export type TOvertimeRequestInsert = typeof overtimeRequests.$inferInsert;
export type TEmployeeTaskSelect = typeof employeeTasks.$inferSelect;
export type TScheduleSelect = typeof schedules.$inferSelect;
export type TEmployeeAddressSelect = typeof employeeAddresses.$inferSelect;
export type TEmployeeAddressInsert = typeof employeeAddresses.$inferInsert;
export type TScheduleInsert = typeof schedules.$inferInsert;
export type TEmployeeTaskInsert = typeof employeeTasks.$inferInsert;
export type TEmployeeSalarySelect = typeof employeeSalaries.$inferSelect;
export type TEmployeeSalaryInsert = typeof employeeSalaries.$inferInsert;
export type TEmployeeSalaryRecordSelect =
	typeof employeeSalaryRecords.$inferSelect;
export type TEmployeeSalaryRecordInsert =
	typeof employeeSalaryRecords.$inferInsert;
export type THumanResourceSettingSelect =
	typeof humanResourceSettings.$inferSelect;
export type THumanResourceSettingInsert =
	typeof humanResourceSettings.$inferInsert;
export type THumanResourceCodeNumberingSelect =
	typeof humanResourceCodeNumberings.$inferSelect;
export type THumanResourceCodeNumberingInsert =
	typeof humanResourceCodeNumberings.$inferInsert;
