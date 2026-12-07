/**
 * M08 employee records on top of ERP-0034 employees: pure rules; the
 * employee scope (company-level + the caller's organization); leave with
 * working days, quota
 * (pending counted), overlap, no self-decision, attendance written on
 * approval and removed on cancel; overtime; the attendance import (all rows
 * or none, errors per row, ambiguous codes); salary summaries (net computed,
 * generated from the salary period or last month, locked once approved,
 * import in rupiah).
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import { AuditWriterDouble } from '../helpers/audit-writer-double';
import type {
	TAttendanceSelect,
	TEmployeeSelect,
	TLeaveRequestSelect,
	TLeaveTypeSelect,
	TOvertimeRequestSelect,
	TEmployeeSalaryRecordSelect,
} from '@drizzle/schemas/human-resource.schema';
import { attendanceRecordSchema, leaveBodySchema, overtimeBodySchema, salaryBodySchema, type THrScope } from '../../src/app/human-resource/contracts/hr-records.contract';
import type { IHrPeopleRepository, TAttendanceUpsert } from '../../src/app/human-resource/contracts/hr-records.repository.interface';
import { AttendanceStateError, AttendanceTimeError, EmployeeStateError, HrNotFoundError, LeaveInvalidError, RequestStateError, SalaryStateError, SelfDecisionError } from '../../src/app/human-resource/errors/hr.errors';
import { AttendanceService } from '../../src/app/human-resource/services/attendance.service';
import { EmployeeService } from '../../src/app/human-resource/services/employee.service';
import { LeaveService } from '../../src/app/human-resource/services/leave.service';
import { HrPeopleService, worksOn } from '../../src/app/human-resource/services/people.service';
import type { TAttendancePay } from '../../src/app/human-resource/utils/payroll-deduction';
import { SalaryService } from '../../src/app/human-resource/services/salary.service';
import { TaskService } from '../../src/app/human-resource/services/task.service';
import { freelanceFields } from '../../src/app/human-resource/services/employee.mappers';
import { FreelanceNotEligibleError, FreelanceRateError } from '../../src/app/human-resource/errors/hr.errors';
import { employeeBaseSchema, updateEmployeeSchema } from '../../src/app/human-resource/contracts/hr.contract';
import type { TEmployeeTaskSelect } from '@drizzle/schemas/human-resource.schema';
import { isBusinessDate, jakartaTime, leaveDates, maskTail, netPay, periodRange, previousPeriod, toJakartaTime } from '../../src/app/human-resource/utils/hr';

const E1 = '0190a1b2-0000-7000-8000-0000000000e1';
const E2 = '0190a1b2-0000-7000-8000-0000000000e2';
const E3 = '0190a1b2-0000-7000-8000-0000000000e3';
const ANNUAL = '0190a1b2-0000-7000-8000-0000000000a1';
const SICK = '0190a1b2-0000-7000-8000-0000000000a2';
const ORG = 'org-sales';
const OTHER_ORG = 'org-other';
const scope: THrScope = { organizationId: ORG, all: false };

let staff: TEmployeeSelect[];
let types: TLeaveTypeSelect[];
let leaves: TLeaveRequestSelect[];
let overtime: TOvertimeRequestSelect[];
let attendance: TAttendanceSelect[];
let salaries: TEmployeeSalaryRecordSelect[];
/** Salary periods in force per employee (ERP-0119), as `SalaryPeriodService.amountsFor` returns them. */
let agreed: Map<string, { baseSalary: number; allowances: number; overtimeHourlyRate?: number | null }>;
/** Payslip PDF jobs queued on approval (ERP-0122). */
let payslipJobs: string[];

/** Jakarta midnight of a business date, as ERP-0034 stores dates. */
const day = (value: string) => new Date(`${value}T00:00:00+07:00`);

const person = (id: string, code: string, extra: Partial<TEmployeeSelect> = {}) =>
	({
		id,
		organizationId: ORG,
		employeeCode: code,
		fullName: `Person ${code}`,
		nationalId: '3201234567890123',
		employmentStatus: 'active',
		hireDate: day('2025-01-01'),
		terminationDate: null,
		userId: null,
		deletedAt: null,
		...extra,
	}) as TEmployeeSelect;

const visible = (employee: TEmployeeSelect, scoped: THrScope) =>
	scoped.all || employee.organizationId === null || employee.organizationId === scoped.organizationId;

const peopleRepository: IHrPeopleRepository = {
	findVisible: async (id, scoped) => staff.find((row) => row.id === id && visible(row, scoped)) ?? null,
	listVisible: async (scoped) => staff.filter((row) => visible(row, scoped)),
	findByCodes: async (codes, scoped) => staff.filter((row) => codes.includes(row.employeeCode.toUpperCase()) && visible(row, scoped)),
};

const people = () => new HrPeopleService(peopleRepository);

const upsert = async (rows: TAttendanceUpsert[]) => {
	for (const row of rows) {
		const existing = attendance.find((item) => item.employeeId === row.employeeId && item.attendanceDate === row.attendanceDate);
		if (existing) Object.assign(existing, row);
		else attendance.push({ ...row, id: crypto.randomUUID() } as TAttendanceSelect);
	}
	return rows.length;
};

const inScope = (scoped: THrScope) => (row: { employeeId: string }) => {
	const employee = staff.find((item) => item.id === row.employeeId);
	return !!employee && visible(employee, scoped);
};

/** U-20: an in-memory document module for leave attachments. */
let leaveDocuments: { id: string; sourceId: string; status: string; files: { id: string; fileName: string }[] }[] = [];
const fakeDocuments = {
	listBySource: async (_module: string, _type: string, sourceId: string) => leaveDocuments.filter((row) => row.sourceId === sourceId) as never,
	createDraft: async (input: { sourceId: string }) => {
		const row = { id: crypto.randomUUID(), sourceId: input.sourceId, status: 'draft', files: [] };
		leaveDocuments.push(row);
		return row as never;
	},
	uploadFile: async (id: string, body: unknown) => {
		const file = (body as { file: File }).file;
		const row = leaveDocuments.find((item) => item.id === id)!;
		const stored = { id: crypto.randomUUID(), fileName: file.name };
		row.files.push(stored);
		return stored as never;
	},
	downloadFile: async (_id: string, fileId: string) => ({ url: `https://files.test/${fileId}`, fileName: 'surat.pdf', mimeType: 'application/pdf' }),
};
const letter = () => new File([new Uint8Array([37, 80, 68, 70])], 'surat-dokter.pdf', { type: 'application/pdf' });

function leaveService() {
	return new LeaveService(
		{
			listTypes: async () => types,
			findType: async (id) => types.find((row) => row.id === id) ?? null,
			paginateLeave: async (_query, scoped) => {
				const data = leaves.filter(inScope(scoped));
				return { meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: data.length, totalPages: 1 }, data };
			},
			findLeave: async (id) => leaves.find((row) => row.id === id) ?? null,
			createLeave: async (data) => {
				const row = { ...data, id: crypto.randomUUID() } as TLeaveRequestSelect;
				leaves.push(row);
				return row;
			},
			transitionLeave: async (id, from, data) => {
				const row = leaves.find((item) => item.id === id);
				return row && from.includes(row.status) ? Object.assign(row, data) : null;
			},
			usedDays: async (employeeId, typeId, year, excludeId) => {
				const rows = leaves.filter(
					(row) => row.employeeId === employeeId && row.leaveTypeId === typeId && row.startDate.startsWith(String(year)) && row.id !== excludeId,
				);
				const sum = (status: string) => rows.filter((row) => row.status === status).reduce((total, row) => total + row.days, 0);
				return { approved: sum('approved'), pending: sum('submitted') };
			},
			overlapping: async (employeeId, start, end, excludeId) =>
				leaves.filter(
					(row) =>
						row.employeeId === employeeId &&
						row.id !== excludeId &&
						['submitted', 'approved'].includes(row.status) &&
						row.startDate <= end &&
						row.endDate >= start,
				),
			paginateOvertime: async (_query, scoped) => {
				const data = overtime.filter(inScope(scoped));
				return { meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: data.length, totalPages: 1 }, data };
			},
			findOvertime: async (id) => overtime.find((row) => row.id === id) ?? null,
			createOvertime: async (data) => {
				const row = { ...data, id: crypto.randomUUID() } as TOvertimeRequestSelect;
				overtime.push(row);
				return row;
			},
			transitionOvertime: async (id, from, data) => {
				const row = overtime.find((item) => item.id === id);
				return row && from.includes(row.status) ? Object.assign(row, data) : null;
			},
			approvedHours: async () =>
				[E1, E2].map((employeeId) => ({
					employeeId,
					hours: overtime.filter((row) => row.employeeId === employeeId && row.status === 'approved').reduce((sum, row) => sum + Number(row.hours), 0),
				})),
			approvedOvertime: async () => [],
			unpaidLeaveIds: async () => [],
			setUnpaidTypes: async () => {},
		},
		{
			upsertMany: upsert,
			removeForLeave: async (leaveRequestId) => {
				const before = attendance.length;
				attendance = attendance.filter((row) => row.leaveRequestId !== leaveRequestId);
				return before - attendance.length;
			},
		},
		people(),
		{ run: (work) => work({} as never) },
		undefined,
		undefined,
		fakeDocuments,
	);
}

function attendanceService() {
	return new AttendanceService(
		{
			listByDate: async (date) => attendance.filter((row) => row.attendanceDate === date),
			listBetween: async (start, end) => attendance.filter((row) => row.attendanceDate >= start && row.attendanceDate <= end),
			upsertMany: upsert,
			removeForLeave: async () => 0,
			paginate: async (_query, scoped) => {
				const data = attendance.filter(inScope(scoped));
				return { meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: data.length, totalPages: 1 }, data };
			},
			findById: async (id) => attendance.find((row) => row.id === id) ?? null,
			findByDay: async (employeeId, date) => attendance.find((row) => row.employeeId === employeeId && row.attendanceDate === date) ?? null,
			insertOne: async (row) => {
				const created = { ...row, id: crypto.randomUUID() } as TAttendanceSelect;
				attendance.push(created);
				return created;
			},
			updateOne: async (id, data) => {
				const row = attendance.find((item) => item.id === id);
				return row ? Object.assign(row, data) : null;
			},
			softDelete: async (id) => {
				const before = attendance.length;
				attendance = attendance.filter((row) => row.id !== id);
				return attendance.length < before;
			},
		},
		people(),
	);
}

/** U-23: item lines per record, by the fake salary repository. */
let salaryItems: { recordId: string; kind: 'allowance' | 'deduction'; category: string; description: string | null; amount: number }[] = [];

function salaryService(attendancePays?: Map<string, TAttendancePay>) {
	return new SalaryService(
		{
			listItems: async (ids) => salaryItems.filter((item) => ids.includes(item.recordId)).map((item, position) => ({ ...item, id: `${item.recordId}-${position}`, salaryRecordId: item.recordId, position }) as never),
			replaceItems: async (recordId, items) => {
				salaryItems = [...salaryItems.filter((item) => item.recordId !== recordId), ...items.map((item) => ({ ...item, recordId }))];
			},
			listPeriod: async (period, scoped) => salaries.filter((row) => row.period === period).filter(inScope(scoped)),
			findById: async (id) => salaries.find((row) => row.id === id) ?? null,
			upsertDraft: async (data) => {
				const existing = salaries.find((row) => row.period === data.period && row.employeeId === data.employeeId);
				if (existing?.status === 'approved') return null;
				if (existing) return Object.assign(existing, data);
				const row = { ...data, id: crypto.randomUUID(), status: 'draft' } as TEmployeeSalaryRecordSelect;
				salaries.push(row);
				return row;
			},
			removeDraft: async (id) => {
				const row = salaries.find((item) => item.id === id && item.status === 'draft');
				if (!row) return false;
				salaries = salaries.filter((item) => item !== row);
				return true;
			},
			approvePeriod: async (period, _actor, scoped) => {
				const drafts = salaries.filter((row) => row.period === period && row.status === 'draft').filter(inScope(scoped));
				for (const row of drafts) row.status = 'approved';
				return drafts.map((row) => row.id);
			},
			listApprovedForEmployee: async (employeeId) => salaries.filter((row) => row.employeeId === employeeId && row.status === 'approved'),
			listEmployeeYear: async () => [],
			listByIds: async (ids) => salaries.filter((row) => ids.includes(row.id)),
			setJournalEntry: async () => {},
			latestApprovedTotals: async () => null,
		},
		people(),
		leaveService(),
		{ run: (work) => work({} as never) },
		{ amountsFor: async () => new Map([...agreed].map(([id, row]) => [id, { overtimeHourlyRate: null, ...row }])) },
		{ enqueue: async (recordId) => void payslipJobs.push(recordId) },
		undefined,
		undefined,
		undefined,
		attendancePays ? { forPeriod: async () => attendancePays } : undefined,
	);
}

const csv = (name: string, text: string) => new File([text], name, { type: 'text/csv' });

beforeEach(() => {
	staff = [person(E1, 'EMP-0001'), person(E2, 'EMP-0002', { organizationId: null }), person(E3, 'EMP-0003', { organizationId: OTHER_ORG })];
	types = [
		{ id: ANNUAL, code: 'ANNUAL', name: 'Cuti tahunan', attendanceStatus: 'leave', usesQuota: true, annualQuotaDays: 12, isActive: true } as TLeaveTypeSelect,
		{ id: SICK, code: 'SICK', name: 'Sakit', attendanceStatus: 'sick', usesQuota: false, annualQuotaDays: 0, isActive: true } as TLeaveTypeSelect,
	];
	leaves = [];
	overtime = [];
	attendance = [];
	salaries = [];
	agreed = new Map();
	payslipJobs = [];
});

describe('HR rules', () => {
	test('leave days skip Sundays; periods, times and masks', () => {
		// 2026-11-07 is a Saturday, 2026-11-08 a Sunday.
		expect(leaveDates('2026-11-06', '2026-11-09')).toEqual(['2026-11-06', '2026-11-07', '2026-11-09']);
		expect(periodRange('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
		expect([previousPeriod('2026-01'), previousPeriod('2026-11')]).toEqual(['2025-12', '2026-10']);
		expect(toJakartaTime(jakartaTime('2026-11-06', '08:30'))).toBe('08:30');
		expect(netPay({ baseSalary: 100, allowances: 20, overtimePay: 5, bonus: 10, deductions: 15 })).toBe(120);
		expect(maskTail('3201234567890123')).toBe('••••••••••••0123');
		expect([isBusinessDate('2026-02-28'), isBusinessDate('2026-11-31'), isBusinessDate('2026-2-1')]).toEqual([true, false, false]);
	});

	test('an employee works from the hire date until the termination date', () => {
		const leaving = person(E1, 'X', { employmentStatus: 'terminated', terminationDate: day('2026-11-10') });
		expect([worksOn(leaving, '2026-11-09'), worksOn(leaving, '2026-11-10')]).toEqual([true, false]);
		expect(worksOn(person(E1, 'X', { hireDate: day('2026-12-01') }), '2026-11-30')).toBe(false);
	});
});

describe('employee scope', () => {
	test('records reach company-level and own-organization employees only; an admin sees all', async () => {
		expect((await people().listActive(scope)).map((row) => row.employeeCode)).toEqual(['EMP-0001', 'EMP-0002']);
		await expect(people().require(scope, E3)).rejects.toBeInstanceOf(HrNotFoundError);
		expect((await people().require({ organizationId: ORG, all: true }, E3)).id).toBe(E3);
		await expect(
			leaveService().createLeave(scope, 'hr', leaveBodySchema.parse({ employeeId: E3, leaveTypeId: SICK, startDate: '2026-11-09', endDate: '2026-11-09' })),
		).rejects.toBeInstanceOf(HrNotFoundError);
	});

	test('ERP-0034 employee reads mask the NIK without employee:read_private and never write it back', async () => {
		const updates: Record<string, unknown>[] = [];
		const service = new EmployeeService(
			{
				findById: async (id: string) => staff.find((row) => row.id === id) ?? null,
				paginate: async () => ({ meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: 1, totalPages: 1 }, data: [staff[0]!] }),
				codeTaken: async () => false,
				managerExists: async () => true,
				update: async (_id: string, patch: Record<string, unknown>) => {
					updates.push(patch);
					return staff[0]!;
				},
			} as never,
			{} as never,
			{} as never,
			{} as never,
		);
		const base = { actor: { userId: 'u', email: 'u@x' }, organizationId: ORG, isPlatformAdmin: false, canManage: true };
		expect((await service.get({ ...base, canReadPrivate: false }, E1)).nationalId).toBe('••••••••••••0123');
		expect((await service.list({ ...base, canReadPrivate: false }, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' } as never)).data[0]!.nationalId).toBe('••••••••••••0123');
		expect((await service.get({ ...base, canReadPrivate: true }, E1)).nationalId).toBe('3201234567890123');
		await service.update({ ...base, canReadPrivate: false }, E1, { fullName: 'Renamed', nationalId: '••••••••••••0123' } as never);
		expect(updates[0]).toMatchObject({ fullName: 'Renamed' });
		expect(updates[0]).not.toHaveProperty('nationalId');
	});

	test('the employee detail carries the linked auth.users account (lists do not); no login gives null', async () => {
		staff[0] = { ...staff[0]!, userId: 'user-1' };
		const asked: string[] = [];
		const service = new EmployeeService(
			{ findById: async (id: string) => staff.find((row) => row.id === id) ?? null, paginate: async () => ({ meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: 1, totalPages: 1 }, data: [staff[0]!] }) } as never,
			{} as never,
			{ get: async () => null } as never,
			{} as never,
			{
				accountDetail: async (userId) => {
					asked.push(userId);
					return { id: userId, email: 'p@x', username: 'person_1', status: 'active' } as never;
				},
			},
		);
		const ctx = { actor: { userId: 'u', email: 'u@x' }, organizationId: ORG, isPlatformAdmin: false, canManage: true, canReadPrivate: true };
		expect((await service.get(ctx, E1)).account).toMatchObject({ id: 'user-1', username: 'person_1', status: 'active' });
		expect((await service.get(ctx, E2)).account).toBeNull();
		expect((await service.list(ctx, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' } as never)).data[0]).not.toHaveProperty('account');
		expect(asked).toEqual(['user-1']);
	});

	test('employee list: gender/marital filters become user ids, rows carry the login avatar and handle', async () => {
		staff[0] = { ...staff[0]!, userId: 'user-1' };
		const requests: Record<string, unknown>[] = [];
		const asked: unknown[] = [];
		const service = new EmployeeService(
			{
				paginate: async (request: Record<string, unknown>) => {
					requests.push(request);
					return { meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: 1, totalPages: 1 }, data: [staff[0]!] };
				},
			} as never,
			{} as never,
			{
				get: async () => null,
				findUserIds: async (filter: unknown) => {
					asked.push(filter);
					return ['user-1'];
				},
			} as never,
			{} as never,
			{
				accountDetail: async () => null,
				summaries: async () => new Map([['user-1', { id: 'user-1', name: 'P', email: 'p@x', emailVerified: true, username: 'person_1', image: 'https://img' }]]),
			},
		);
		const ctx = { actor: { userId: 'u', email: 'u@x' }, organizationId: ORG, isPlatformAdmin: false, canManage: true, canReadPrivate: true };
		const page = await service.list(ctx, { page: 1, limit: 20, sort: 'createdAt', order: 'desc', gender: 'female', employmentType: 'contract', sortBy: 'hireDate', sortDir: 'desc' } as never);
		expect(asked).toEqual([{ gender: 'female', maritalStatus: undefined }]);
		expect(requests[0]).toMatchObject({ userIds: ['user-1'], employmentType: 'contract', sortBy: 'hireDate', sortDir: 'desc' });
		expect(page.data[0]!.login).toEqual({ username: 'person_1', image: 'https://img' });
		// Without a personal-field filter the user module is not asked.
		await service.list(ctx, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' } as never);
		expect(asked).toHaveLength(1);
		expect(requests[1]).toMatchObject({ userIds: null });
		// "Organization level" filters on the caller's own organization.
		await service.list(ctx, { page: 1, limit: 20, sort: 'createdAt', order: 'desc', scope: 'organization' } as never);
		expect(requests[2]).toMatchObject({ scope: 'organization', organizationId: ORG });
	});

	test('an employee who is not active cannot get new records', async () => {
		staff[0]!.employmentStatus = 'inactive';
		await expect(people().requireActive(scope, E1)).rejects.toBeInstanceOf(EmployeeStateError);
	});
});

describe('U-23 itemised salary lines (RU-18)', () => {
	test('lines add to the fixed allowances and the other deductions, replace the old lines and come back on the month', async () => {
		salaryItems = [];
		const body = salaryBodySchema.parse({
			period: '2026-11',
			employeeId: E1,
			baseSalary: 5_000_000_00,
			allowances: 200_000_00,
			items: [
				{ kind: 'allowance', category: 'transport', description: 'Transport proyek', amount: 150_000_00 },
				{ kind: 'deduction', category: 'cash_advance', description: 'Kasbon 2 dari 5', amount: 300_000_00 },
				{ kind: 'deduction', category: 'fine', amount: 50_000_00 },
			],
		});
		const saved = await salaryService().save(scope, 'hr', body);
		expect([saved.allowances, saved.deductions]).toEqual([350_000_00, 350_000_00]);
		const month = await salaryService().period(scope, '2026-11');
		expect(month.rows[0]!.items.map((item) => [item.kind, item.category, item.amount])).toEqual([
			['allowance', 'transport', 150_000_00],
			['deduction', 'cash_advance', 300_000_00],
			['deduction', 'fine', 50_000_00],
		]);
		await salaryService().save(scope, 'hr', salaryBodySchema.parse({ period: '2026-11', employeeId: E1, baseSalary: 5_000_000_00, items: [] }));
		expect((await salaryService().period(scope, '2026-11')).rows[0]!.items).toEqual([]);
	});

	test('a category must belong to its kind', () => {
		expect(salaryBodySchema.safeParse({ period: '2026-11', employeeId: E1, baseSalary: 1, items: [{ kind: 'allowance', category: 'fine', amount: 1 }] }).success).toBe(false);
		expect(salaryBodySchema.safeParse({ period: '2026-11', employeeId: E1, baseSalary: 1, items: [{ kind: 'deduction', category: 'loan', amount: 0 }] }).success).toBe(false);
	});
});

describe('leave', () => {
	const record = (extra: Record<string, unknown>, file?: File) =>
		leaveService().createLeave(scope, 'hr', leaveBodySchema.parse({ employeeId: E1, leaveTypeId: ANNUAL, startDate: '2026-11-09', endDate: '2026-11-13', ...extra }), file);

	test('quota counts approved and pending days; overlap is refused', async () => {
		const first = await record({});
		expect(first.days).toBe(5);
		await expect(record({ startDate: '2026-11-12', endDate: '2026-11-12' })).rejects.toMatchObject({ key: 'hr.leave.overlap' });
		await record({ startDate: '2026-12-01', endDate: '2026-12-05' }); // 5 more, 2 left
		await expect(record({ startDate: '2026-12-14', endDate: '2026-12-16' })).rejects.toMatchObject({ key: 'hr.leave.quota', params: { remaining: 2, requested: 3 } });
		// Sick leave has no quota.
		expect((await record({ leaveTypeId: SICK, startDate: '2026-12-21', endDate: '2026-12-26' }, letter())).days).toBe(6);
		const [balance] = await leaveService().balances(scope, E1, 2026);
		expect(balance).toMatchObject({ approved: 0, pending: 10, remaining: 2 });
	});

	test('only someone else decides; approval writes attendance, cancelling removes it', async () => {
		const leave = await record({ startDate: '2026-11-07', endDate: '2026-11-09' });
		await expect(leaveService().approveLeave(scope, 'hr', leave.id, null)).rejects.toBeInstanceOf(SelfDecisionError);
		const approved = await leaveService().approveLeave(scope, 'owner', leave.id, 'OK');
		expect(approved).toMatchObject({ status: 'approved', decidedBy: 'owner', employee: { employeeCode: 'EMP-0001' } });
		expect(attendance.map((row) => [row.attendanceDate, row.status, row.source])).toEqual([
			['2026-11-07', 'leave', 'leave'],
			['2026-11-09', 'leave', 'leave'],
		]);
		await leaveService().cancelLeave(scope, 'hr', leave.id, 'Dibatalkan');
		expect(attendance).toHaveLength(0);
		expect(leaves[0]!.status).toBe('cancelled');
	});

	test('a request of an employee outside the scope cannot be decided or listed', async () => {
		const leave = await leaveService().createLeave(
			{ organizationId: OTHER_ORG, all: false },
			'hr',
			leaveBodySchema.parse({ employeeId: E3, leaveTypeId: SICK, startDate: '2026-11-09', endDate: '2026-11-09' }),
			letter(),
		);
		await expect(leaveService().approveLeave(scope, 'owner', leave.id, null)).rejects.toBeInstanceOf(HrNotFoundError);
		expect((await leaveService().listLeave(scope, { page: 1, limit: 20, sort: 'createdAt', order: 'desc' })).data).toHaveLength(0);
	});

	test('U-20 (RU-14): a sick leave needs the doctor\'s letter, kept in the document module and listed on the request', async () => {
		leaveDocuments = [];
		await expect(record({ leaveTypeId: SICK, startDate: '2026-11-10', endDate: '2026-11-10' })).rejects.toMatchObject({ key: 'hr.leave.attachmentRequired' });
		const sick = await record({ leaveTypeId: SICK, startDate: '2026-11-10', endDate: '2026-11-10' }, letter());
		expect(sick.attachments).toEqual([{ documentId: leaveDocuments[0]!.id, fileId: leaveDocuments[0]!.files[0]!.id, fileName: 'surat-dokter.pdf' }]);
		// A second file joins the same document; the link comes from the document module.
		const more = await leaveService().addAttachment(scope, 'hr', sick.id, letter());
		expect(more.attachments).toHaveLength(2);
		expect(leaveDocuments).toHaveLength(1);
		expect((await leaveService().attachmentLink(scope, 'hr', sick.id, more.attachments[1]!.fileId)).url).toContain(more.attachments[1]!.fileId);
		await expect(leaveService().attachmentLink(scope, 'hr', sick.id, crypto.randomUUID())).rejects.toBeInstanceOf(HrNotFoundError);
		// Other types may go without a file.
		expect((await record({ startDate: '2026-11-16', endDate: '2026-11-16' })).attachments).toEqual([]);
	});

	test('U-20 (D34): HR cancelling an approved leave gives a reason; the employee portal path does not need one', async () => {
		const leave = await record({ startDate: '2026-11-09', endDate: '2026-11-09' });
		await leaveService().approveLeave(scope, 'owner', leave.id, null);
		await expect(leaveService().cancelLeave(scope, 'hr', leave.id, null, { requireReason: true })).rejects.toMatchObject({ key: 'hr.leave.cancelReasonRequired' });
		await expect(leaveService().cancelLeave(scope, 'hr', leave.id, '  ', { requireReason: true })).rejects.toMatchObject({ key: 'hr.leave.cancelReasonRequired' });
		expect((await leaveService().cancelLeave(scope, 'hr', leave.id, null)).status).toBe('cancelled');
	});

	test('a weekend-only range has no working day', async () => {
		await expect(record({ startDate: '2026-11-08', endDate: '2026-11-08' })).rejects.toBeInstanceOf(LeaveInvalidError);
	});

	test('overtime: recorded, decided by someone else, hours summed for the month', async () => {
		const service = leaveService();
		const row = await service.createOvertime(scope, 'hr', { employeeId: E1, workDate: '2026-11-05', hours: 2.5, reason: null });
		expect(row.hours).toBe('2.50');
		await expect(service.approveOvertime(scope, 'hr', row.id, null)).rejects.toBeInstanceOf(SelfDecisionError);
		await service.approveOvertime(scope, 'owner', row.id, null);
		expect((await service.approvedHours('2026-11')).find((item) => item.employeeId === E1)?.hours).toBe(2.5);
	});
});

describe('attendance', () => {
	test('the day sheet saves manual rows but keeps leave days, for visible employees', async () => {
		attendance.push({ id: 'x', employeeId: E2, attendanceDate: '2026-11-06', status: 'leave', source: 'leave', leaveRequestId: 'l' } as TAttendanceSelect);
		const result = await attendanceService().saveDay(scope, 'hr', '2026-11-06', [
			{ employeeId: E1, status: 'present', checkIn: '08:00', checkOut: '17:00', notes: null },
			{ employeeId: E2, status: 'absent', checkIn: null, checkOut: null, notes: null },
		]);
		expect(result).toEqual({ saved: 1, skipped: 1 });
		expect(attendance.find((row) => row.employeeId === E2)?.status).toBe('leave');
		const sheet = await attendanceService().day(scope, '2026-11-06');
		expect(sheet.map((row) => row.employee.employeeCode)).toEqual(['EMP-0001', 'EMP-0002']);
		expect(sheet.find((row) => row.employee.id === E1)?.record).toMatchObject({ status: 'present', checkIn: '08:00', checkOut: '17:00' });
		await expect(
			attendanceService().saveDay(scope, 'hr', '2026-11-06', [{ employeeId: E3, status: 'present', checkIn: null, checkOut: null, notes: null }]),
		).rejects.toBeInstanceOf(HrNotFoundError);
	});

	test('an import with one bad row imports nothing and reports every problem by row', async () => {
		const bad = csv(
			'absen.csv',
			'kode_karyawan,tanggal,status,jam_masuk,jam_pulang,catatan\nEMP-0001,2026-11-02,hadir,08:00,17:00,\nEMP-0003,2026-11-02,hadir,,,\nEMP-0002,2026-13-40,terbang,9,,\n',
		);
		const result = await attendanceService().import(scope, 'hr', bad);
		expect(result.imported).toBe(0);
		// EMP-0003 belongs to another organization: unknown to this caller.
		expect(result.errors.map((error) => [error.row, error.code])).toEqual([
			[3, 'employeeUnknown'],
			[4, 'dateInvalid'],
			[4, 'statusInvalid'],
			[4, 'timeInvalid'],
		]);
		expect(attendance).toHaveLength(0);
		const good = csv('absen.csv', 'kode;tanggal;status;masuk;pulang;catatan\nEMP-0001;2026-11-02;Hadir;08:00;17:00;\nEMP-0002;2026-11-02;sakit;;;Surat dokter\n');
		expect(await attendanceService().import(scope, 'hr', good)).toEqual({ imported: 2, errors: [] });
		expect(attendance.map((row) => [row.status, row.source])).toEqual([
			['present', 'import'],
			['sick', 'import'],
		]);
	});

	test('U-17 (RU-12): leave is never entered by hand or imported; field and freelance rows are marked', async () => {
		expect(attendanceRecordSchema.safeParse({ employeeId: E1, date: '2026-11-02', status: 'leave', checkIn: null, checkOut: null }).success).toBe(false);
		expect(attendanceRecordSchema.safeParse({ employeeId: E1, date: '2026-11-02', status: 'sick', checkIn: null, checkOut: null }).success).toBe(true);
		const file = csv('absen.csv', 'kode;tanggal;status;masuk;pulang;catatan\nEMP-0001;2026-11-02;cuti;;;\n');
		const result = await attendanceService().import(scope, 'hr', file);
		expect(result).toEqual({ imported: 0, errors: [{ row: 2, code: 'statusLeave', value: 'cuti' }] });
		staff[0] = { ...staff[0]!, placement: 'field' } as typeof staff[number];
		const sheet = await attendanceService().day(scope, '2026-11-02');
		expect(sheet.find((row) => row.employee.id === E1)?.siteCheckIn).toBe(true);
		expect(sheet.find((row) => row.employee.id === E2)?.siteCheckIn).toBe(false);
	});

	test('a code used in two visible organizations is reported, not guessed', async () => {
		staff.push(person(crypto.randomUUID(), 'EMP-0001', { organizationId: null }));
		const file = csv('absen.csv', 'kode;tanggal;status;masuk;pulang;catatan\nEMP-0001;2026-11-02;hadir;;;\n');
		expect((await attendanceService().import(scope, 'hr', file)).errors).toEqual([{ row: 2, code: 'employeeAmbiguous', value: 'EMP-0001' }]);
	});
});

describe('slice 1: editing records', () => {
	test('a submitted leave can be edited (own row left out of overlap and quota); a decided one cannot', async () => {
		const service = leaveService();
		const created = await service.createLeave(
			scope,
			'hr',
			leaveBodySchema.parse({ employeeId: E1, leaveTypeId: ANNUAL, startDate: '2026-11-09', endDate: '2026-11-20' }),
		);
		// 11 working days are used; widening its own range to the full 12-day quota must not trip overlap or quota on itself.
		const edited = await service.updateLeave(
			scope,
			created.id,
			leaveBodySchema.parse({ employeeId: E1, leaveTypeId: ANNUAL, startDate: '2026-11-09', endDate: '2026-11-21' }),
		);
		expect(edited.days).toBe(12);
		await expect(
			service.updateLeave(scope, created.id, leaveBodySchema.parse({ employeeId: E1, leaveTypeId: ANNUAL, startDate: '2026-11-09', endDate: '2026-11-25' })),
		).rejects.toMatchObject({ key: 'hr.leave.quota' });
		await service.approveLeave(scope, 'owner', created.id, null);
		await expect(
			service.updateLeave(scope, created.id, leaveBodySchema.parse({ employeeId: E1, leaveTypeId: SICK, startDate: '2026-11-09', endDate: '2026-11-09' })),
		).rejects.toBeInstanceOf(RequestStateError);
	});

	test('a submitted overtime can be edited; an approved one cannot', async () => {
		const service = leaveService();
		const created = await service.createOvertime(scope, 'hr', overtimeBodySchema.parse({ employeeId: E1, workDate: '2026-11-09', hours: 2 }));
		expect((await service.updateOvertime(scope, created.id, overtimeBodySchema.parse({ employeeId: E1, workDate: '2026-11-10', hours: 3.5 }))).hours).toBe('3.50');
		await service.approveOvertime(scope, 'owner', created.id, null);
		await expect(
			service.updateOvertime(scope, created.id, overtimeBodySchema.parse({ employeeId: E1, workDate: '2026-11-10', hours: 1 })),
		).rejects.toMatchObject({ key: 'hr.requestState.edit' });
	});

	test('attendance rows: create once per day, edit, delete; leave days stay with their leave', async () => {
		const service = attendanceService();
		const body = (extra: Record<string, unknown> = {}) =>
			attendanceRecordSchema.parse({ employeeId: E1, date: '2026-11-09', status: 'present', checkIn: '08:00', checkOut: '17:00', ...extra });
		const row = await service.create(scope, 'hr', body());
		expect(row).toMatchObject({ attendanceDate: '2026-11-09', checkIn: '08:00', source: 'manual', employee: { employeeCode: 'EMP-0001' } });
		await expect(service.create(scope, 'hr', body())).rejects.toBeInstanceOf(AttendanceStateError);
		await expect(service.create(scope, 'hr', body({ date: '2026-11-10', checkIn: '18:00' }))).rejects.toBeInstanceOf(AttendanceTimeError);
		await expect(service.create(scope, 'hr', body({ employeeId: E3 }))).rejects.toBeInstanceOf(HrNotFoundError);
		expect((await service.update(scope, 'hr', row.id, body({ status: 'sick', checkIn: null, checkOut: null }))).status).toBe('sick');
		expect((await service.list(scope, attendanceRecordSchema.partial().parse({}) as never)).data).toHaveLength(1);
		expect(await service.remove(scope, row.id)).toEqual({ removed: true });
		await expect(service.remove(scope, row.id)).rejects.toBeInstanceOf(HrNotFoundError);

		attendance.push({ id: 'leave-day', employeeId: E1, attendanceDate: '2026-11-11', status: 'leave', source: 'leave', leaveRequestId: 'lv' } as TAttendanceSelect);
		await expect(service.update(scope, 'hr', 'leave-day', body({ date: '2026-11-11' }))).rejects.toMatchObject({ key: 'hr.attendance.leaveOwned' });
		await expect(service.remove(scope, 'leave-day')).rejects.toMatchObject({ key: 'hr.attendance.leaveOwned' });
	});
});

describe('slice 1: tasks', () => {
	test('a task is soft deleted once; tasks of employees outside the scope are not found', async () => {
		let tasks: TEmployeeTaskSelect[] = [
			{ id: 't1', employeeId: E1, title: 'A', status: 'open' } as TEmployeeTaskSelect,
			{ id: 't3', employeeId: E3, title: 'B', status: 'open' } as TEmployeeTaskSelect,
		];
		const service = new TaskService(
			{
				paginate: async () => ({ meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: 0, totalPages: 0 }, data: [] }),
				findById: async (id) => tasks.find((row) => row.id === id) ?? null,
				create: async () => {
					throw new Error('unused');
				},
				update: async () => null,
				softDelete: async (id) => {
					const before = tasks.length;
					tasks = tasks.filter((row) => row.id !== id);
					return tasks.length < before;
				},
			},
			people(),
		);
		expect(await service.remove(scope, 't1')).toEqual({ removed: true });
		await expect(service.remove(scope, 't1')).rejects.toBeInstanceOf(HrNotFoundError);
		await expect(service.remove(scope, 't3')).rejects.toBeInstanceOf(HrNotFoundError);
		expect(tasks.map((row) => row.id)).toEqual(['t3']);
	});
});

describe('salary summaries', () => {
	test('net pay is computed; generate copies last month; approval locks the period', async () => {
		const service = salaryService();
		salaries.push({ id: 'prev', period: '2026-10', employeeId: E2, employeeName: 'Person EMP-0002', baseSalary: 4_000_000_00, allowances: 300_000_00, status: 'approved' } as TEmployeeSalaryRecordSelect);
		const saved = await service.save(scope, 'hr', salaryBodySchema.parse({ period: '2026-11', employeeId: E1, baseSalary: 5_000_000_00, allowances: 500_000_00, deductions: 100_000_00 }));
		expect(saved.netPay).toBe(5_400_000_00);
		await expect(
			service.save(scope, 'hr', salaryBodySchema.parse({ period: '2026-11', employeeId: E1, baseSalary: 0, deductions: 1 })),
		).rejects.toMatchObject({ key: 'hr.salary.netNegative' });
		const generated = await service.generate(scope, 'hr', '2026-11');
		// E3 is outside the scope; E2 gets last month's base and allowances.
		expect(generated.rows.map((row) => row.employeeId).sort()).toEqual([E1, E2].sort());
		expect(generated.rows.find((row) => row.employeeId === E2)).toMatchObject({ baseSalary: 4_000_000_00, allowances: 300_000_00, netPay: 4_300_000_00 });
		// A salary period in force wins over last month's summary (ERP-0119).
		salaries = salaries.filter((row) => !(row.period === '2026-11' && row.employeeId === E2));
		agreed.set(E2, { baseSalary: 4_500_000_00, allowances: 0 });
		expect((await service.generate(scope, 'hr', '2026-11')).rows.find((row) => row.employeeId === E2)).toMatchObject({ baseSalary: 4_500_000_00, allowances: 0 });
		expect((await service.approve(scope, 'owner', '2026-11')).state).toBe('approved');
		// ERP-0122: one payslip job per record this approval locked (not the earlier October one).
		expect(payslipJobs.sort()).toEqual(salaries.filter((row) => row.period === '2026-11').map((row) => row.id).sort());
		await expect(service.approve(scope, 'owner', '2026-11')).rejects.toBeInstanceOf(SalaryStateError);
		await expect(service.save(scope, 'hr', salaryBodySchema.parse({ period: '2026-11', employeeId: E1, baseSalary: 1 }))).rejects.toMatchObject({ key: 'hr.salary.locked' });
	});

	test('B-39: drafts take the attendance deductions and overtime; HR edits them; other deductions are kept', async () => {
		const pay: TAttendancePay = {
			workingDays: 22,
			absentDays: 1,
			unpaidLeaveDays: 0,
			lateCount: 2,
			fieldDays: 1,
			overtimeHours: 3,
			absenceDeduction: 200_000_00,
			unpaidLeaveDeduction: 0,
			lateDeduction: 50_000_00,
			prorateDeduction: 0,
			overtimePay: 139_884_39,
			overtimeComputed: true,
		};
		agreed.set(E1, { baseSalary: 4_400_000_00, allowances: 0 });
		const service = salaryService(new Map([[E1, pay]]));
		const generated = await service.generate(scope, 'hr', '2026-11');
		const row = generated.rows.find((item) => item.employeeId === E1)!;
		expect(row).toMatchObject({ absenceDeduction: 200_000_00, lateDeduction: 50_000_00, deductions: 250_000_00, overtimePay: 139_884_39, workingDays: 22, fieldDays: 1 });
		expect(row.overtimeHours).toBe(3);
		expect(row.netPay).toBe(4_400_000_00 + 139_884_39 - 250_000_00);
		// PG-5: HR lowers the late deduction and adds another deduction of Rp 10.000.
		const edited = await service.save(
			scope,
			'hr',
			salaryBodySchema.parse({ period: '2026-11', employeeId: E1, baseSalary: 4_400_000_00, overtimePay: 139_884_39, absenceDeduction: 200_000_00, lateDeduction: 25_000_00, deductions: 10_000_00 }),
		);
		expect(edited).toMatchObject({ lateDeduction: 25_000_00, deductions: 235_000_00 });
		// Recomputing from attendance restores the computed amounts and keeps the other deduction.
		const applied = await service.applyAttendance(scope, '2026-11');
		expect(applied.rows.find((item) => item.employeeId === E1)).toMatchObject({ lateDeduction: 50_000_00, deductions: 260_000_00 });
	});

	test('import reads rupiah, all rows or none', async () => {
		const service = salaryService();
		const bad = csv('gaji.csv', 'kode,pokok,tunjangan,lembur,bonus,potongan,catatan\nEMP-0001,5.000.000,500000,0,0,0,\nEMP-0002,abc,0,0,0,0,\n');
		expect((await service.import(scope, 'hr', '2026-11', bad)).errors).toEqual([{ row: 3, code: 'amountInvalid', value: 'abc' }]);
		expect(salaries).toHaveLength(0);
		const good = csv('gaji.csv', 'kode,pokok,tunjangan,lembur,bonus,potongan,catatan\nEMP-0001,5.000.000,500000,250000,0,"100000",Catatan\nEMP-0002,4500000,0,0,1000000,0,\n');
		expect(await service.import(scope, 'hr', '2026-11', good)).toEqual({ imported: 2, errors: [] });
		expect(salaries[0]).toMatchObject({ baseSalary: 5_000_000_00, netPay: 5_650_000_00, notes: 'Catatan' });
	});
});

/* ------------------------------------------------------------------ */
/* B-45 (KL-1, KL-3, KL-4): placement and freelance employees           */
/* ------------------------------------------------------------------ */

describe('freelance employees (B-45)', () => {
	test('a freelance employee cannot request leave or overtime; others still can', async () => {
		staff[0] = person(E1, 'EMP-0001', { employmentType: 'freelance', placement: 'field', freelanceRateType: 'daily', freelanceDailyRate: 200_000_00 });
		await expect(
			leaveService().createLeave(scope, 'hr', leaveBodySchema.parse({ employeeId: E1, leaveTypeId: ANNUAL, startDate: '2026-11-09', endDate: '2026-11-10' })),
		).rejects.toBeInstanceOf(FreelanceNotEligibleError);
		await expect(
			leaveService().createOvertime(scope, 'hr', overtimeBodySchema.parse({ employeeId: E1, workDate: '2026-11-09', hours: 2, reason: 'Lembur' })),
		).rejects.toMatchObject({ key: 'hr.freelance.overtime' });
		expect(leaves).toHaveLength(0);
		expect(overtime).toHaveLength(0);
		expect((await leaveService().createLeave(scope, 'hr', leaveBodySchema.parse({ employeeId: E2, leaveTypeId: ANNUAL, startDate: '2026-11-09', endDate: '2026-11-10' }))).days).toBe(2);
	});

	test('the monthly salary run leaves freelance employees out', async () => {
		staff[1] = person(E2, 'EMP-0002', { organizationId: null, employmentType: 'freelance', freelanceRateType: 'daily', freelanceDailyRate: 200_000_00 });
		const generated = await salaryService().generate(scope, 'hr', '2026-11');
		expect(generated.rows.map((row) => row.employeeId)).toEqual([E1]);
	});

	test('freelance pay fields: kept only for freelance, daily needs a rate, lump sum keeps none', () => {
		expect(freelanceFields({ employmentType: 'permanent', freelanceRateType: 'daily', freelanceDailyRate: 1 })).toEqual({ freelanceRateType: null, freelanceDailyRate: null });
		expect(freelanceFields({ employmentType: 'freelance', freelanceRateType: 'daily', freelanceDailyRate: 200_000_00 })).toEqual({
			freelanceRateType: 'daily',
			freelanceDailyRate: 200_000_00,
		});
		expect(freelanceFields({ employmentType: 'freelance', freelanceRateType: 'lump_sum', freelanceDailyRate: 5 })).toEqual({ freelanceRateType: 'lump_sum', freelanceDailyRate: null });
		expect(() => freelanceFields({ employmentType: 'freelance', freelanceRateType: 'daily', freelanceDailyRate: null })).toThrow(FreelanceRateError);
		// No rate type given: daily by default, so the rate is still required.
		expect(() => freelanceFields({ employmentType: 'freelance' })).toThrow(FreelanceRateError);
	});

	test('the employee body takes placement (default office) and the freelance type', () => {
		expect(employeeBaseSchema.parse({ fullName: 'A' })).toMatchObject({ placement: 'office', employmentType: 'permanent' });
		expect(employeeBaseSchema.parse({ fullName: 'B', placement: 'field', employmentType: 'freelance', freelanceRateType: 'daily', freelanceDailyRate: 200_000_00 })).toMatchObject({
			placement: 'field',
			employmentType: 'freelance',
			freelanceDailyRate: 200_000_00,
		});
		expect(employeeBaseSchema.safeParse({ fullName: 'C', placement: 'mixed' }).success).toBe(false);
	});

	test('B-45-F1: a patch that omits a field leaves it alone (no defaults on update)', () => {
		const patch = updateEmployeeSchema.parse({ placement: 'field' });
		expect(patch.placement).toBe('field');
		expect(patch.employmentType).toBeUndefined();
		expect(patch.employmentStatus).toBeUndefined();
		expect(patch.workType).toBeUndefined();
		expect(updateEmployeeSchema.parse({ freelanceDailyRate: 1 }).placement).toBeUndefined();
	});
});

/** P7-3: hands a hand-built service the audit writer and runner the container injects. */
function arm<T extends object>(service: T, withRunner = false): AuditWriterDouble {
	const audit = new AuditWriterDouble();
	Object.assign(service, { audit }, withRunner ? { transactions: { run: async (work: (tx: unknown) => Promise<unknown>) => work('tx') } } : {});
	return audit;
}

describe('K1 maker-checker on leave and overtime (P7-3)', () => {
	test('a leave the owner recorded can be approved by the owner and is audited', async () => {
		const service = leaveService();
		const audit = arm(service);
		const leave = await service.createLeave(scope, 'aqim', leaveBodySchema.parse({ employeeId: E1, leaveTypeId: ANNUAL, startDate: '2026-11-09', endDate: '2026-11-10' }));
		await expect(service.approveLeave(scope, 'aqim', leave.id, null, ['hr'])).rejects.toBeInstanceOf(SelfDecisionError);
		const approved = await service.approveLeave(scope, 'aqim', leave.id, null, ['owner']);
		expect(approved.status).toBe('approved');
		expect(audit.txEntries.map(({ entry }) => [entry.action, entry.targetType, entry.meta?.self_approved])).toEqual([
			['leave.approved', 'leave_request', true],
		]);
	});

	test('overtime: the owner decides their own, audited only on approval; others need a colleague', async () => {
		const service = leaveService();
		const audit = arm(service);
		const row = await service.createOvertime(scope, 'aqim', overtimeBodySchema.parse({ employeeId: E1, workDate: '2026-11-09', hours: 2, reason: 'Lembur' }));
		await expect(service.approveOvertime(scope, 'aqim', row.id, null, ['hr'])).rejects.toBeInstanceOf(SelfDecisionError);
		expect((await service.approveOvertime(scope, 'aqim', row.id, null, ['owner'])).status).toBe('approved');
		expect(audit.txEntries.map(({ entry }) => entry.action)).toEqual(['overtime.approved']);
	});
});
