/**
 * PK-10 demo data for the portal menu and the "Hari ini" card (dev only).
 *
 * @remarks
 * Three employees on seed logins, one per menu shape (KL 6.1, KL 6.2):
 * - Ade (`ade_seed`, Freelancer): a freelance field employee with a daily
 *   rate and an open task on `PRJ-DEMO-001`, so he sees Proyek saya, Kasbon and
 *   Rekap upah, and no Cuti, Lembur, Jadwal or Slip gaji.
 * - Bilal (`bilal_seed`): an office employee with an open task on the demo
 *   project, so his "Hari ini" card is the field task and Kasbon shows.
 * - Bella (`bella_seed`): an office employee with no project task, so her card
 *   is the office check-in and Kasbon stays hidden.
 *
 * Idempotent: an employee is reused when one exists on the login, a task when
 * one with the same title exists on the project. A second run inserts
 * nothing.
 */
import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { rupiah } from '@ims-erp/common/money';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import { employees } from '../../../drizzle/schemas/human-resource.schema';
import { projects } from '../../../drizzle/schemas/project.schema';
import { tasks } from '../../../drizzle/schemas/task.schema';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';
import { DEMO_PROJECT_CODE } from './project-demo.seeder';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

type TDemoEmployee = {
	email: string;
	code: string;
	fullName: string;
	placement: 'office' | 'field';
	freelance: boolean;
	/** Title of an open task on the demo project, or null for none. */
	taskTitle: string | null;
};

const PEOPLE: readonly TDemoEmployee[] = [
	{
		email: 'ade.seed@example.com',
		code: 'DEMO-PK10-ADE',
		fullName: 'Ade',
		placement: 'field',
		freelance: true,
		taskTitle: 'Demo PK-10: tarik kabel reader lantai 2',
	},
	{
		email: 'bilal.seed@example.com',
		code: 'DEMO-PK10-BILAL',
		fullName: 'Bilal',
		placement: 'office',
		freelance: false,
		taskTitle: 'Demo PK-10: serah terima dokumen ke pelanggan',
	},
	{
		email: 'bella.seed@example.com',
		code: 'DEMO-PK10-BELLA',
		fullName: 'Bella',
		placement: 'office',
		freelance: false,
		taskTitle: null,
	},
];

/** Ade's daily rate, Rp 250.000 in sen. */
const ADE_DAILY_RATE = rupiah(250_000);

export async function seedPortalMenuDemo(): Promise<void> {
	if (isProductionEnv()) return;
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	const [project] = await drizzleDB
		.select({ id: projects.id })
		.from(projects)
		.where(and(eq(projects.code, DEMO_PROJECT_CODE), isNull(projects.deletedAt)))
		.limit(1);
	if (!organization || !project) {
		logger.info('Portal menu demo skipped: the organization or the demo project is missing');
		return;
	}

	const inserted = { employees: 0, tasks: 0 };
	for (const person of PEOPLE) {
		const [user] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, person.email)).limit(1);
		if (!user) {
			logger.info({ email: person.email }, 'Portal menu demo: seed person missing, skipped');
			continue;
		}
		inserted.employees += await ensureEmployee(organization.id, user.id, person);
		if (person.taskTitle) inserted.tasks += await ensureTask(project.id, user.id, person.taskTitle);
	}
	logger.info(inserted, 'Portal menu demo seeded');
}

/** The employee row on the login: reused when present. Returns 1 when inserted. */
async function ensureEmployee(organizationId: string, userId: string, person: TDemoEmployee): Promise<number> {
	const [existing] = await drizzleDB
		.select({ id: employees.id })
		.from(employees)
		.where(and(eq(employees.userId, userId), isNull(employees.deletedAt)))
		.limit(1);
	if (existing) return 0;
	const now = new Date();
	await drizzleDB.insert(employees).values({
		organizationId,
		userId,
		employeeCode: person.code,
		fullName: person.fullName,
		email: person.email,
		employmentStatus: 'active',
		employmentType: person.freelance ? 'freelance' : 'permanent',
		workType: 'onsite',
		placement: person.placement,
		freelanceRateType: person.freelance ? 'daily' : null,
		freelanceDailyRate: person.freelance ? ADE_DAILY_RATE : null,
		createdAt: now,
		updatedAt: now,
	});
	return 1;
}

/** An open task on the demo project, on its title. Returns 1 when inserted. */
async function ensureTask(projectId: string, userId: string, title: string): Promise<number> {
	const [existing] = await drizzleDB
		.select({ id: tasks.id })
		.from(tasks)
		.where(and(eq(tasks.projectId, projectId), eq(tasks.title, title), isNull(tasks.deletedAt)))
		.limit(1);
	if (existing) return 0;
	const now = new Date();
	await drizzleDB.insert(tasks).values({
		projectId,
		position: 60,
		title,
		stage: 'installation',
		assigneeEmployeeId: await employeeOfUser(userId),
		status: 'todo',
		createdBy: userId,
		createdAt: now,
		updatedAt: now,
	});
	return 1;
}

/** ADR-0035: a task is assigned to the live employee of a login. */
async function employeeOfUser(userId: string): Promise<string | null> {
	const [row] = await drizzleDB
		.select({ id: employees.id })
		.from(employees)
		.where(and(eq(employees.userId, userId), isNull(employees.deletedAt)))
		.limit(1);
	return row?.id ?? null;
}
