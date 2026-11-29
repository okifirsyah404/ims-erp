import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { employees, workReports } from '../../../drizzle/schemas/human-resource.schema';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** The demo freelancer of the B-45 seeder. */
const DEMO_FREELANCE_CODE = 'DEMO-B45-FL';

/** Jakarta business date `days` from today. */
function businessDate(days: number): string {
	return new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Daily work reports for the B-44 screens (LK-1 to LK-4) and the B-45
 * freelance pay recap.
 *
 * @remarks
 * - Dev only; idempotent on (employee, date): a date that already has a
 *   report is skipped, so a second run inserts nothing.
 * - The demo freelancer gets reports on 3 and 1 days ago but not 2 days ago:
 *   with the B-45 seeder's three accepted check-ins that makes 2 valid days.
 * - The first active employee with a login gets reports on 3 and 1 days ago:
 *   2 days ago and today show as "can still be caught up" in the portal.
 */
export async function seedWorkReportDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Work report demo skipped in production');
		return;
	}
	const [freelancer] = await drizzleDB
		.select({ id: employees.id, organizationId: employees.organizationId })
		.from(employees)
		.where(and(eq(employees.employeeCode, DEMO_FREELANCE_CODE), isNull(employees.deletedAt)))
		.limit(1);
	const [staff] = await drizzleDB
		.select({ id: employees.id, organizationId: employees.organizationId })
		.from(employees)
		.where(and(isNotNull(employees.userId), eq(employees.employmentStatus, 'active'), isNull(employees.deletedAt)))
		.orderBy(asc(employees.employeeCode))
		.limit(1);

	const plan: { employee: { id: string; organizationId: string | null } | undefined; offset: number; workDone: string; hours: string }[] = [
		{ employee: freelancer, offset: -3, workDone: 'Tarik kabel dan pasang 4 reader di lantai 1 (demo B-44)', hours: '8.00' },
		{ employee: freelancer, offset: -1, workDone: 'Uji fungsi controller dan rapikan kabel (demo B-44)', hours: '7.00' },
		{ employee: staff, offset: -3, workDone: 'Rekap penawaran dan follow-up pelanggan (demo B-44)', hours: '8.00' },
		{ employee: staff, offset: -1, workDone: 'Siapkan dokumen serah terima proyek (demo B-44)', hours: '6.50' },
	];

	let inserted = 0;
	const now = new Date();
	for (const row of plan) {
		if (!row.employee) continue;
		const reportDate = businessDate(row.offset);
		const [existing] = await drizzleDB
			.select({ id: workReports.id })
			.from(workReports)
			.where(and(eq(workReports.employeeId, row.employee.id), eq(workReports.reportDate, reportDate), isNull(workReports.deletedAt)))
			.limit(1);
		if (existing) continue;
		await drizzleDB.insert(workReports).values({
			organizationId: row.employee.organizationId,
			employeeId: row.employee.id,
			reportDate,
			workDone: row.workDone,
			hoursWorked: row.hours,
			planTomorrow: 'Lanjut pekerjaan berikutnya',
			submittedAt: new Date(`${reportDate}T17:30:00+07:00`),
			isLate: false,
			createdAt: now,
			updatedAt: now,
		});
		inserted += 1;
	}
	logger.info({ inserted }, 'Work report demo seeded');
}
