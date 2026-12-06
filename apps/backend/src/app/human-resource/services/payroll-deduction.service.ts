import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import type { TEmployeeSelect } from '@drizzle/schemas/human-resource.schema';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import { ATTENDANCE_REPOSITORY_TOKEN, HR_SETTINGS_REPOSITORY_TOKEN, LEAVE_REPOSITORY_TOKEN, SCHEDULE_REPOSITORY_TOKEN } from '../constants/di';
import type { THrScope } from '../contracts/hr-records.contract';
import type { IAttendanceRepository, ILeaveRepository } from '../contracts/hr-records.repository.interface';
import {
	DEDUCTION_KEYS,
	type IHrSettingsRepository,
	PAYROLL_SETTING_GROUP,
	type TPayrollDeductionSettings,
} from '../contracts/payroll-settings.contract';
import type { IScheduleRepository } from '../contracts/schedule.repository.interface';
import { periodRange } from '../utils/hr';
import { attendancePay, DEDUCTION_DEFAULTS, overtimePayOf, type TAttendancePay, type TDeductionSettings, type TOvertimeRule } from '../utils/payroll-deduction';

const dayOf = (value: Date | null) => (value ? businessDateOf(value) : null);

/**
 * Attendance deductions and overtime pay of a payroll month (B-39).
 *
 * @remarks
 * Loads the month's schedules, attendance, unpaid leave, approved overtime and
 * verified project site check-ins (project lookup contract, B-45) once, then
 * applies {@link attendancePay} per employee. Settings are company-wide in
 * `human_resource.settings` (`payroll`), edited by application admins like the
 * statutory settings.
 */
@injectable()
export class PayrollDeductionService {
	constructor(
		@inject(HR_SETTINGS_REPOSITORY_TOKEN) private readonly settings: IHrSettingsRepository,
		@inject(ATTENDANCE_REPOSITORY_TOKEN) private readonly attendance: Pick<IAttendanceRepository, 'listBetween'>,
		@inject(SCHEDULE_REPOSITORY_TOKEN) private readonly schedules: Pick<IScheduleRepository, 'listBetween'>,
		@inject(LEAVE_REPOSITORY_TOKEN)
		private readonly leave: Pick<ILeaveRepository, 'listTypes' | 'approvedOvertime' | 'unpaidLeaveIds' | 'setUnpaidTypes'>,
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN) private readonly projects: Pick<ProjectLookupService, 'verifiedSiteDays'>,
	) {}

	private async rules(): Promise<TDeductionSettings> {
		const names = Object.keys(DEDUCTION_KEYS) as (keyof typeof DEDUCTION_KEYS)[];
		const values = await Promise.all(names.map(async (name) => (await this.settings.find(PAYROLL_SETTING_GROUP, DEDUCTION_KEYS[name]))?.settingValue));
		const raw = Object.fromEntries(names.map((name, index) => [name, values[index]])) as Record<keyof typeof DEDUCTION_KEYS, string | null | undefined>;
		const count = (value: string | null | undefined, fallback: number) => {
			const parsed = value === null || value === undefined || value === '' ? Number.NaN : Number(value);
			return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
		};
		return {
			absenceEnabled: raw.absenceEnabled === 'true',
			unpaidLeaveEnabled: raw.unpaidLeaveEnabled === 'true',
			lateEnabled: raw.lateEnabled === 'true',
			prorateEnabled: raw.prorateEnabled === 'true',
			lateToleranceMinutes: count(raw.lateToleranceMinutes, DEDUCTION_DEFAULTS.lateToleranceMinutes),
			lateDeductionAmount: count(raw.lateDeductionAmount, DEDUCTION_DEFAULTS.lateDeductionAmount),
			overtimePayEnabled: raw.overtimePayEnabled === 'true',
			overtimeHourlyRate: raw.overtimeHourlyRate ? count(raw.overtimeHourlyRate, 0) : null,
		};
	}

	async get(): Promise<TPayrollDeductionSettings> {
		const [rules, types] = await Promise.all([this.rules(), this.leave.listTypes(true)]);
		return { ...rules, unpaidLeaveTypeIds: types.filter((type) => !type.isPaid).map((type) => type.id) };
	}

	async save(actorUserId: string, body: TPayrollDeductionSettings): Promise<TPayrollDeductionSettings> {
		const writes: [string, string | null, 'boolean' | 'number'][] = [
			[DEDUCTION_KEYS.absenceEnabled, String(body.absenceEnabled), 'boolean'],
			[DEDUCTION_KEYS.unpaidLeaveEnabled, String(body.unpaidLeaveEnabled), 'boolean'],
			[DEDUCTION_KEYS.lateEnabled, String(body.lateEnabled), 'boolean'],
			[DEDUCTION_KEYS.prorateEnabled, String(body.prorateEnabled), 'boolean'],
			[DEDUCTION_KEYS.lateToleranceMinutes, String(body.lateToleranceMinutes), 'number'],
			[DEDUCTION_KEYS.lateDeductionAmount, String(body.lateDeductionAmount), 'number'],
			[DEDUCTION_KEYS.overtimePayEnabled, String(body.overtimePayEnabled), 'boolean'],
			[DEDUCTION_KEYS.overtimeHourlyRate, body.overtimeHourlyRate === null ? null : String(body.overtimeHourlyRate), 'number'],
		];
		for (const [key, value, type] of writes) await this.settings.upsert(PAYROLL_SETTING_GROUP, key, value, type, actorUserId);
		await this.leave.setUnpaidTypes(body.unpaidLeaveTypeIds);
		return this.get();
	}

	/** The attendance-based pay of each employee for the month (with their base salary). */
	/**
	 * U-21: the estimated pay of one overtime, with the same rule the payroll
	 * applies (the employee's own rate, the company rate or the formula).
	 */
	async estimateOvertime(hours: number, baseSalary: number, employeeRate: number | null): Promise<{ paidHours: number; pay: number; rule: TOvertimeRule }> {
		return overtimePayOf(hours, baseSalary, employeeRate, await this.rules());
	}

	async forPeriod(
		scope: THrScope,
		period: string,
		people: { employee: TEmployeeSelect; baseSalary: number; overtimeHourlyRate?: number | null }[],
	): Promise<Map<string, TAttendancePay>> {
		const result = new Map<string, TAttendancePay>();
		if (people.length === 0) return result;
		const { start, end } = periodRange(period);
		const ids = people.map(({ employee }) => employee.id);
		const [settings, schedules, attendance, unpaid, overtime, siteDays] = await Promise.all([
			this.rules(),
			this.schedules.listBetween(start, end, scope),
			this.attendance.listBetween(start, end),
			this.leave.unpaidLeaveIds(start, end),
			this.leave.approvedOvertime(start, end),
			this.projects.verifiedSiteDays(ids, start, end),
		]);
		const unpaidLeaveIds = new Set(unpaid);
		const group = <T extends { employeeId: string }>(rows: T[]) => {
			const map = new Map<string, T[]>();
			for (const row of rows) {
				const list = map.get(row.employeeId);
				if (list) list.push(row);
				else map.set(row.employeeId, [row]);
			}
			return map;
		};
		const scheduleBy = group(schedules);
		const attendanceBy = group(attendance);
		const overtimeBy = group(overtime);
		const fieldBy = group(siteDays);
		for (const { employee, baseSalary, overtimeHourlyRate } of people) {
			result.set(
				employee.id,
				attendancePay({
					period,
					baseSalary,
					hireDate: dayOf(employee.hireDate),
					terminationDate: dayOf(employee.terminationDate),
					schedule: (scheduleBy.get(employee.id) ?? []).map((row) => ({ date: row.workDate, start: row.shiftStart, dayOff: row.isDayOff })),
					attendance: (attendanceBy.get(employee.id) ?? []).map((row) => ({
						date: row.attendanceDate,
						status: row.status,
						checkInAt: row.checkInAt,
						leaveRequestId: row.leaveRequestId,
					})),
					unpaidLeaveIds,
					fieldDates: new Set((fieldBy.get(employee.id) ?? []).map((row) => row.businessDate)),
					overtime: (overtimeBy.get(employee.id) ?? []).map((row) => ({ date: row.workDate, hours: row.hours })),
					overtimeHourlyRate: overtimeHourlyRate ?? null,
					settings,
				}),
			);
		}
		return result;
	}
}
