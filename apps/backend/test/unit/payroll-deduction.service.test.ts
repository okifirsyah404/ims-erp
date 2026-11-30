import { describe, expect, test } from 'bun:test';
import { PayrollDeductionService } from '../../src/app/human-resource/services/payroll-deduction.service';
import { attendancePay, DEDUCTION_DEFAULTS, type TAttendancePayInput, type TDeductionSettings } from '../../src/app/human-resource/utils/payroll-deduction';

const PERIOD = '2026-11';
const BASE = 4_400_000 * 100;

/** Monday to Friday of November 2026 (21 days) plus Saturday 7 November: 22 working days. */
function schedule(start = '08:00'): TAttendancePayInput['schedule'] {
	const rows: TAttendancePayInput['schedule'] = [];
	for (let day = 1; day <= 30; day += 1) {
		const date = `${PERIOD}-${String(day).padStart(2, '0')}`;
		const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
		const working = (weekday >= 1 && weekday <= 5) || date === '2026-11-07';
		rows.push({ date, start: working ? start : null, dayOff: !working });
	}
	return rows;
}

/** A check-in at HH:MM Jakarta time on a date. */
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+07:00`);

const settings = (overrides: Partial<TDeductionSettings> = {}): TDeductionSettings => ({
	...DEDUCTION_DEFAULTS,
	absenceEnabled: true,
	lateEnabled: true,
	lateToleranceMinutes: 15,
	lateDeductionAmount: 25_000 * 100,
	...overrides,
});

function input(overrides: Partial<TAttendancePayInput> = {}): TAttendancePayInput {
	return {
		period: PERIOD,
		baseSalary: BASE,
		hireDate: null,
		terminationDate: null,
		schedule: schedule(),
		attendance: [],
		unpaidLeaveIds: new Set(),
		fieldDates: new Set(),
		overtime: [],
		settings: settings(),
		...overrides,
	};
}

describe('attendance pay (B-39)', () => {
	test('PG-2 worked example: 22 days, one absence and two late arrivals', () => {
		const pay = attendancePay(
			input({
				attendance: [
					{ date: '2026-11-03', status: 'absent', checkInAt: null, leaveRequestId: null },
					{ date: '2026-11-04', status: 'present', checkInAt: at('2026-11-04', '08:20'), leaveRequestId: null },
					{ date: '2026-11-05', status: 'present', checkInAt: at('2026-11-05', '08:20'), leaveRequestId: null },
					// Within the 15-minute tolerance: on time.
					{ date: '2026-11-06', status: 'present', checkInAt: at('2026-11-06', '08:15'), leaveRequestId: null },
				],
			}),
		);
		expect(pay.workingDays).toBe(22);
		expect(pay.absentDays).toBe(1);
		expect(pay.absenceDeduction).toBe(200_000 * 100);
		expect(pay.lateCount).toBe(2);
		expect(pay.lateDeduction).toBe(50_000 * 100);
	});

	test('a field day without a field start time is never late nor absent (PG-6)', () => {
		const pay = attendancePay(
			input({
				fieldDates: new Set(['2026-11-10', '2026-11-11']),
				attendance: [
					{ date: '2026-11-10', status: 'present', checkInAt: at('2026-11-10', '10:30'), leaveRequestId: null },
					{ date: '2026-11-11', status: 'absent', checkInAt: null, leaveRequestId: null },
				],
			}),
		);
		expect(pay.fieldDays).toBe(2);
		expect(pay.lateCount).toBe(0);
		expect(pay.absentDays).toBe(0);
		expect(pay.absenceDeduction + pay.lateDeduction).toBe(0);
	});

	test('statutory overtime: 1/173 of base, 1.5x the first hour and 2x after (KF-H2)', () => {
		const pay = attendancePay(input({ overtime: [{ date: '2026-11-12', hours: 3 }], settings: settings({ overtimePayEnabled: true }) }));
		expect(pay.overtimeHours).toBe(3);
		expect(pay.overtimePay).toBe(Math.round((BASE / 173) * (1.5 + 2 * 2)));
		expect(pay.overtimeComputed).toBe(true);
	});

	test('a flat hourly overtime rate', () => {
		const pay = attendancePay(
			input({ overtime: [{ date: '2026-11-12', hours: 2.5 }], settings: settings({ overtimePayEnabled: true, overtimeHourlyRate: 30_000 * 100 }) }),
		);
		expect(pay.overtimePay).toBe(75_000 * 100);
	});

	test('switched off: counts are reported, amounts are zero, overtime is left to HR', () => {
		const pay = attendancePay(
			input({
				settings: { ...DEDUCTION_DEFAULTS },
				overtime: [{ date: '2026-11-12', hours: 2 }],
				attendance: [{ date: '2026-11-03', status: 'absent', checkInAt: null, leaveRequestId: null }],
			}),
		);
		expect(pay.absentDays).toBe(1);
		expect(pay.absenceDeduction).toBe(0);
		expect(pay.overtimeHours).toBe(2);
		expect(pay.overtimeComputed).toBe(false);
	});

	test('unpaid leave days and pro rata for a mid-month hire', () => {
		const pay = attendancePay(
			input({
				hireDate: '2026-11-09',
				unpaidLeaveIds: new Set(['leave-1']),
				attendance: [
					{ date: '2026-11-16', status: 'permit', checkInAt: null, leaveRequestId: 'leave-1' },
					{ date: '2026-11-17', status: 'permit', checkInAt: null, leaveRequestId: 'leave-1' },
					// Before the hire date: covered by the pro rata, not counted twice.
					{ date: '2026-11-03', status: 'absent', checkInAt: null, leaveRequestId: null },
				],
				settings: settings({ unpaidLeaveEnabled: true, prorateEnabled: true }),
			}),
		);
		// 2-7 November: Mon-Fri 2..6 plus Saturday 7 = 6 working days before the hire date.
		expect(pay.prorateDeduction).toBe(Math.round((BASE * 6) / 22));
		expect(pay.unpaidLeaveDays).toBe(2);
		expect(pay.unpaidLeaveDeduction).toBe(Math.round((BASE * 2) / 22));
		expect(pay.absentDays).toBe(0);
	});

	test('B-39-F1: a schedule for part of the month; the other dates count Monday to Saturday', () => {
		// One scheduled week (2-8 November: Mon-Fri shifts, Sat and Sun off), nothing else.
		const week = schedule().filter((row) => row.date >= '2026-11-02' && row.date <= '2026-11-08').map((row) => ({ ...row, dayOff: row.dayOff || row.date === '2026-11-07' }));
		// 5 scheduled days + Monday to Saturday from the 9th to the 30th (19 days; the 1st is a Sunday).
		expect(attendancePay(input({ schedule: week })).workingDays).toBe(24);
	});

	test('without a schedule, Monday to Saturday are the working days', () => {
		expect(attendancePay(input({ schedule: [] })).workingDays).toBe(25);
	});

	test('the deductions never exceed the base salary', () => {
		const attendance = schedule()
			.filter((row) => !row.dayOff)
			.map((row) => ({ date: row.date, status: 'absent', checkInAt: null, leaveRequestId: null }));
		const pay = attendancePay(input({ attendance, settings: settings({ lateDeductionAmount: 1_000_000 * 100 }) }));
		expect(pay.absenceDeduction).toBe(BASE);
		expect(pay.lateDeduction).toBe(0);
	});
});

describe('payroll deduction settings and month (B-39)', () => {
	function service() {
		const store = new Map<string, string | null>();
		const unpaid: string[][] = [];
		const types = [
			{ id: 'type-annual', isPaid: true },
			{ id: 'type-unpaid', isPaid: false },
		];
		const svc = new PayrollDeductionService(
			{
				find: async (_group, key) => (store.has(key) ? ({ settingValue: store.get(key) ?? null } as never) : null),
				upsert: async (_group, key, value) => {
					store.set(key, value);
				},
			},
			{ listBetween: async () => [{ employeeId: 'e1', attendanceDate: '2026-11-03', status: 'absent', checkInAt: null, leaveRequestId: null }] as never },
			{ listBetween: async () => schedule().map((row) => ({ employeeId: 'e1', workDate: row.date, shiftStart: row.start, isDayOff: row.dayOff })) as never },
			{
				listTypes: async () => types as never,
				approvedOvertime: async () => [{ employeeId: 'e1', workDate: '2026-11-12', hours: 3 }],
				unpaidLeaveIds: async () => [],
				setUnpaidTypes: async (ids) => {
					unpaid.push(ids);
				},
			},
			{ verifiedSiteDays: async () => [{ employeeId: 'e1', businessDate: '2026-11-10', projectId: 'p', projectCode: 'PRJ-1' }] },
		);
		return { svc, store, unpaid };
	}

	test('defaults: everything off, 15 minutes tolerance, unpaid types from the leave types', async () => {
		const { svc } = service();
		expect(await svc.get()).toEqual({ ...DEDUCTION_DEFAULTS, unpaidLeaveTypeIds: ['type-unpaid'] });
	});

	test('save writes the keys and the unpaid leave types; the month uses them', async () => {
		const { svc, store, unpaid } = service();
		await svc.save('owner', { ...settings({ overtimePayEnabled: true }), unpaidLeaveTypeIds: ['type-unpaid'] });
		expect(store.get('late_deduction_amount')).toBe(String(25_000 * 100));
		expect(store.get('overtime_hourly_rate')).toBeNull();
		expect(unpaid).toEqual([['type-unpaid']]);
		const pays = await svc.forPeriod({ organizationId: 'org', isPlatformAdmin: false } as never, PERIOD, [
			{ employee: { id: 'e1', hireDate: null, terminationDate: null } as never, baseSalary: BASE },
		]);
		const pay = pays.get('e1')!;
		expect(pay.absenceDeduction).toBe(200_000 * 100);
		expect(pay.fieldDays).toBe(1);
		expect(pay.overtimePay).toBe(Math.round((BASE / 173) * 5.5));
	});
});
