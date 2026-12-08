import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { organizations } from '../../../drizzle/schemas/auth.schema';
import { attendances, employeeSalaries, employees, overtimeRequests, schedules } from '../../../drizzle/schemas/human-resource.schema';
import { projects, siteAttendances } from '../../../drizzle/schemas/project.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';
import { DEMO_PROJECT_CODE, DEMO_SITE_RADIUS_METERS, demoOfficeSiteId } from './project-demo.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** Anchor of the demo employee (B-39): a code outside the EMP numbering series. */
const DEMO_PAYROLL_CODE = 'DEMO-B39-PAY';
/** Rp 4.400.000 a month (integer IDR minor units, ADR-0002). */
const BASE_SALARY = 440_000_000;
/** The worked example of the owner (PG-2): 22 scheduled working days. */
const WORKING_DAYS = 22;

/** The current Jakarta month, `YYYY-MM`. */
const currentPeriod = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7);

/**
 * 22 working days of the month: Monday to Friday, then Saturdays from the
 * start of the month until there are 22 (or Fridays dropped from the end when
 * a month has more than 22 weekdays).
 */
function workingDates(period: string): string[] {
	const [year, month] = period.split('-').map(Number) as [number, number];
	const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const dates = Array.from({ length: last }, (_, index) => `${period}-${String(index + 1).padStart(2, '0')}`);
	const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
	const chosen = dates.filter((date) => weekday(date) >= 1 && weekday(date) <= 5);
	for (const saturday of dates.filter((date) => weekday(date) === 6)) {
		if (chosen.length >= WORKING_DAYS) break;
		chosen.push(saturday);
	}
	return chosen.sort().slice(0, WORKING_DAYS);
}

/**
 * One office employee with a month of schedule, attendance and overtime for
 * the B-39 payroll deductions (PG-2 to PG-6, KF-H2).
 *
 * @remarks
 * - Dev only; idempotent on {@link DEMO_PAYROLL_CODE}: the month's rows are
 *   written with the employee, once, for the month the seeder first runs in.
 * - Rp 4.400.000 base salary, 22 working days (shift 08:00-17:00): the 1st
 *   working day absent, the 2nd and 3rd checked in at 08:20 (late beyond a
 *   15-minute tolerance), the 4th on time, the 5th a field day (a verified
 *   site check-in on the demo project at 10:30, never late), and 3 approved
 *   overtime hours on the 4th. With the deductions switched on (absence,
 *   late Rp 25.000, tolerance 15 minutes), "Calculate from attendance" gives
 *   Rp 200.000 absence and Rp 50.000 late.
 * - The field day is skipped until the demo project exists.
 */
export async function seedPayrollAttendanceDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Payroll attendance demo skipped in production');
		return;
	}
	const [existing] = await drizzleDB
		.select({ id: employees.id })
		.from(employees)
		.where(and(eq(employees.employeeCode, DEMO_PAYROLL_CODE), isNull(employees.deletedAt)))
		.limit(1);
	if (existing) {
		logger.info({ inserted: 0 }, 'Payroll attendance demo already seeded');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	if (!organization) return;

	const period = currentPeriod();
	const dates = workingDates(period);
	const [absent, late1, late2, onTime, field] = dates as [string, string, string, string, string];
	const now = new Date();

	const [employee] = await drizzleDB
		.insert(employees)
		.values({
			organizationId: organization.id,
			employeeCode: DEMO_PAYROLL_CODE,
			fullName: 'Demo Gaji Absensi (B-39)',
			employmentStatus: 'active',
			employmentType: 'permanent',
			workType: 'onsite',
			placement: 'office',
			hireDate: new Date('2025-01-01T00:00:00+07:00'),
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: employees.id });
	const employeeId = employee!.id;

	await drizzleDB.insert(employeeSalaries).values({
		employeeId,
		baseSalary: BASE_SALARY,
		fixedAllowances: 0,
		effectiveFrom: '2025-01-01',
		isActive: true,
		createdAt: now,
		updatedAt: now,
	});

	const [year, month] = period.split('-').map(Number) as [number, number];
	const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const working = new Set(dates);
	await drizzleDB.insert(schedules).values(
		Array.from({ length: last }, (_, index) => {
			const workDate = `${period}-${String(index + 1).padStart(2, '0')}`;
			const on = working.has(workDate);
			return {
				employeeId,
				workDate,
				shiftStart: on ? '08:00' : null,
				shiftEnd: on ? '17:00' : null,
				shiftLabel: on ? 'Kantor' : null,
				isDayOff: !on,
				createdAt: now,
				updatedAt: now,
			};
		}),
	);

	const checkIn = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+07:00`);
	await drizzleDB.insert(attendances).values([
		{ employeeId, attendanceDate: absent, status: 'absent', source: 'manual', notes: 'Demo B-39: alpa', createdAt: now, updatedAt: now },
		...[late1, late2].map((date) => ({
			employeeId,
			attendanceDate: date,
			status: 'present' as const,
			checkInAt: checkIn(date, '08:20'),
			checkOutAt: checkIn(date, '17:00'),
			source: 'manual' as const,
			notes: 'Demo B-39: terlambat 20 menit',
			createdAt: now,
			updatedAt: now,
		})),
		{
			employeeId,
			attendanceDate: onTime,
			status: 'present',
			checkInAt: checkIn(onTime, '08:05'),
			checkOutAt: checkIn(onTime, '20:00'),
			source: 'manual',
			createdAt: now,
			updatedAt: now,
		},
		{
			employeeId,
			attendanceDate: field,
			status: 'present',
			checkInAt: checkIn(field, '10:30'),
			source: 'manual',
			notes: 'Demo B-39: tugas lapangan',
			createdAt: now,
			updatedAt: now,
		},
	]);

	await drizzleDB.insert(overtimeRequests).values({
		employeeId,
		workDate: onTime,
		hours: '3.00',
		reason: 'Demo B-39: lembur 3 jam',
		status: 'approved',
		decidedAt: now,
		createdAt: now,
		updatedAt: now,
	});

	const [project] = await drizzleDB
		.select({ id: projects.id, picUserId: projects.picUserId })
		.from(projects)
		.where(and(eq(projects.code, DEMO_PROJECT_CODE), isNull(projects.deletedAt)))
		.limit(1);
	if (project?.picUserId) {
		const demoSiteId = await demoOfficeSiteId(project.id);
		await drizzleDB.insert(siteAttendances).values({
			organizationId: organization.id,
			projectId: project.id,
			employeeId,
			userId: project.picUserId,
			businessDate: field,
			checkInAt: checkIn(field, '10:30'),
			latitude: '-6.1753920',
			longitude: '106.8271530',
			distanceMeters: '25.00',
			radiusMeters: DEMO_SITE_RADIUS_METERS,
			// ERP-0330: measured against the demo office site.
			siteId: demoSiteId,
			status: 'verified',
			selfieKey: 'demo/b39/selfie-placeholder.jpg',
			selfieContentType: 'image/jpeg',
			note: 'Demo B-39',
			createdAt: now,
			updatedAt: now,
		});
	}
	logger.info({ inserted: 1, period, fieldDay: Boolean(project?.picUserId) }, 'Payroll attendance demo seeded');
}
