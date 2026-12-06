import { describe, expect, test } from 'bun:test';
import { overtimeBodySchema, overtimeMinutes } from '../../src/app/human-resource/contracts/hr-records.contract';
import { salaryPeriodCreateSchema } from '../../src/app/human-resource/contracts/salary-period.contract';
import { overtimePayOf, paidOvertimeHours } from '../../src/app/human-resource/utils/payroll-deduction';

/** U-21 (ERP-0284): overtime from start and end times, paid per half hour, priced by the employee's own rate first. */
const E1 = '0190a1b2-0000-7000-8000-0000000000e1';
const on = { overtimePayEnabled: true, overtimeHourlyRate: null };

describe('U-21 overtime times (RU-15)', () => {
	test('start and end give the hours; an end before the start ran past midnight', () => {
		expect(overtimeMinutes('17:00', '19:30')).toBe(150);
		expect(overtimeMinutes('22:00', '01:00')).toBe(180);
		expect(overtimeBodySchema.parse({ employeeId: E1, workDate: '2026-12-07', startTime: '17:00', endTime: '19:20' })).toMatchObject({ startTime: '17:00', endTime: '19:20', hours: 2.33 });
		expect(overtimeBodySchema.parse({ employeeId: E1, workDate: '2026-12-07', hours: 1.5 })).toMatchObject({ startTime: null, endTime: null, hours: 1.5 });
	});

	test('both times or none; something to count; not the same time twice', () => {
		expect(overtimeBodySchema.safeParse({ employeeId: E1, workDate: '2026-12-07', startTime: '17:00' }).success).toBe(false);
		expect(overtimeBodySchema.safeParse({ employeeId: E1, workDate: '2026-12-07' }).success).toBe(false);
		expect(overtimeBodySchema.safeParse({ employeeId: E1, workDate: '2026-12-07', startTime: '17:00', endTime: '17:00' }).success).toBe(false);
		expect(overtimeBodySchema.safeParse({ employeeId: E1, workDate: '2026-12-07', startTime: '25:00', endTime: '26:00' }).success).toBe(false);
	});

	test('pay counts the hours rounded down to the half hour', () => {
		expect([paidOvertimeHours(1.33), paidOvertimeHours(2.5), paidOvertimeHours(2.49), paidOvertimeHours(0.25)]).toEqual([1, 2.5, 2, 0]);
	});
});

describe('U-21 overtime rate (RU-16)', () => {
	test('employee rate, then company rate, then the PP 35/2021 formula; off pays nothing', () => {
		expect(overtimePayOf(2.5, 5_190_000_00, 100_000_00, on)).toEqual({ paidHours: 2.5, pay: 250_000_00, rule: 'employee' });
		expect(overtimePayOf(2.5, 5_190_000_00, null, { overtimePayEnabled: true, overtimeHourlyRate: 50_000_00 })).toEqual({ paidHours: 2.5, pay: 125_000_00, rule: 'company' });
		// 5,190,000 / 173 = 30,000 per hour; 1 h x 1.5 + 1.5 h x 2 = 4.5 weighted hours.
		expect(overtimePayOf(2.5, 5_190_000_00, null, on)).toEqual({ paidHours: 2.5, pay: 135_000_00, rule: 'formula' });
		expect(overtimePayOf(2.5, 5_190_000_00, 100_000_00, { overtimePayEnabled: false, overtimeHourlyRate: null })).toEqual({ paidHours: 2.5, pay: 0, rule: 'off' });
	});

	test('the salary period takes an optional own rate', () => {
		expect(salaryPeriodCreateSchema.parse({ effectiveFrom: '2026-12-01', baseSalary: 1 }).overtimeHourlyRate).toBeUndefined();
		expect(salaryPeriodCreateSchema.parse({ effectiveFrom: '2026-12-01', baseSalary: 1, overtimeHourlyRate: 100_000_00 }).overtimeHourlyRate).toBe(100_000_00);
		expect(salaryPeriodCreateSchema.safeParse({ effectiveFrom: '2026-12-01', baseSalary: 1, overtimeHourlyRate: -1 }).success).toBe(false);
	});
});
