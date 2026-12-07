import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { employees, employeeTasks, type TaskStatus } from '../../../drizzle/schemas/human-resource.schema';
import { isProductionEnv } from '../../../config/providers/env';
import { addDays } from '../../../src/app/human-resource/utils/hr';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** One demo task: due date as days from the run day (`null` = no due date). */
type TDemoTask = { title: string; description: string | null; dueInDays: number | null; status: TaskStatus };

/**
 * The demo HR tasks (U-15, finding D8): every state the `/hr/tasks` page and
 * the employee detail section show — open with a due date, overdue, due
 * today, without a due date, done and cancelled. Fixed text, never faker.
 */
export const DEMO_HR_TASKS: readonly TDemoTask[] = [
	{ title: 'Siapkan kartu akses tamu untuk minggu depan', description: 'Cek stok kartu di lemari admin, cetak 20 kartu baru bila kurang dari 10.', dueInDays: 5, status: 'open' },
	{ title: 'Rekap absensi lapangan bulan lalu', description: 'Cocokkan check-in lokasi dengan laporan harian; kirim ke SDM.', dueInDays: -3, status: 'open' },
	{ title: 'Perpanjang SIM operasional', description: null, dueInDays: 0, status: 'open' },
	{ title: 'Rapikan arsip kontrak kerja', description: 'Scan kontrak 2025 yang belum ada di modul Dokumen.', dueInDays: null, status: 'open' },
	{ title: 'Ikuti pelatihan K3 instalasi', description: 'Pelatihan daring, unggah sertifikat setelah selesai.', dueInDays: 10, status: 'open' },
	{ title: 'Serahkan fotokopi KTP dan NPWP', description: null, dueInDays: -10, status: 'done' },
	{ title: 'Kembalikan laptop inventaris lama', description: 'Serahkan ke admin kantor beserta charger.', dueInDays: -5, status: 'done' },
	{ title: 'Survei lokasi gudang cadangan', description: 'Dibatalkan: gudang cadangan tidak jadi disewa.', dueInDays: 2, status: 'cancelled' },
];

/** Today's business date in Asia/Jakarta. */
function todayJakarta(): string {
	return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * Seeds `human_resource.employee_tasks` (U-15): {@link DEMO_HR_TASKS} spread
 * over the first active office employees by code, so the task list and the
 * employee detail section have data in development.
 *
 * Idempotent by anchor: a demo task is skipped when its employee already has
 * a live task with the same title, so a second run inserts nothing. Due dates
 * are relative to the run day (an "overdue" task stays overdue).
 */
export async function seedHrTasks(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Production environment; skipping HR tasks');
		return;
	}
	const people = await drizzleDB
		.select({ id: employees.id })
		.from(employees)
		.where(and(isNull(employees.deletedAt), eq(employees.employmentStatus, 'active'), eq(employees.placement, 'office')))
		.orderBy(asc(employees.employeeCode))
		.limit(DEMO_HR_TASKS.length);
	if (people.length === 0) {
		logger.info('No active office employees; skipping HR tasks');
		return;
	}

	const existing = await drizzleDB
		.select({ employeeId: employeeTasks.employeeId, title: employeeTasks.title })
		.from(employeeTasks)
		.where(and(isNull(employeeTasks.deletedAt), inArray(employeeTasks.employeeId, people.map((person) => person.id))));
	const taken = new Set(existing.map((row) => `${row.employeeId}|${row.title}`));

	const today = todayJakarta();
	const now = new Date();
	const rows = DEMO_HR_TASKS.flatMap((task, index) => {
		const person = people[index % people.length]!;
		if (taken.has(`${person.id}|${task.title}`)) return [];
		return [
			{
				employeeId: person.id,
				title: task.title,
				description: task.description,
				dueDate: task.dueInDays === null ? null : addDays(today, task.dueInDays),
				status: task.status,
				doneAt: task.status === 'done' ? now : null,
				createdBy: null,
				createdAt: now,
				updatedAt: now,
			},
		];
	});
	if (rows.length === 0) {
		logger.info('human_resource.employee_tasks demo rows already seeded; skipping');
		return;
	}
	const written = await drizzleDB.insert(employeeTasks).values(rows).returning({ id: employeeTasks.id });
	logger.info({ created: written.length }, 'Seeded human_resource.employee_tasks');
}
