/**
 * M09-7 demo data for employee advances (dev only).
 *
 * @remarks
 * - Fahri (technician) gets an employee row in the seed organization when he
 *   has none yet (anchored on his login), and an `in_progress` task on
 *   `PRJ-DEMO-001`, so he holds an active project task (KL-10).
 * - Two `submitted` advances for Fahri on that project: one he requested
 *   (Aqim approves it: UAT step 1 starts here, disbursement and the
 *   settlement are done on screen), one Aqim created for him (Aqim approves
 *   his own advance and the audit log shows the self-approval: UAT step 2).
 * - The B-45 freelancer (`DEMO-B45-FL`, no login, no task) is the employee an
 *   advance is refused for (UAT step 3); nothing is seeded for it.
 * - Nothing is disbursed here: a `disbursed` advance without its payment and
 *   journal would leave the ledger inconsistent.
 *
 * Idempotent: the employee on Fahri's login, the task on its title in the
 * demo project, the advances on their demo codes (outside the numbering
 * series). A second run inserts nothing.
 */
import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import { employeeAdvances } from '../../../drizzle/schemas/finance.schema';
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

const DEMO = {
	technicianEmail: 'fahri.seed@example.com',
	ownerEmail: 'aqim.seed@example.com',
	employeeCode: 'DEMO-M097-FAHRI',
	taskTitle: 'Demo M09-7: pasang reader pintu belakang',
	ownAdvanceCode: 'DEMO/ADV/M097/0001',
	ownerAdvanceCode: 'DEMO/ADV/M097/0002',
} as const;

const DAY_MS = 86_400_000;

/** Jakarta business date `offset` days from today. */
function businessDate(offset: number): string {
	return new Date(Date.now() + 7 * 3_600_000 + offset * DAY_MS).toISOString().slice(0, 10);
}

/** Dev only; skipped when the organization, the demo project or the seed people are missing. */
export async function seedEmployeeAdvanceDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Employee advance demo skipped in production');
		return;
	}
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
	const [technician] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, DEMO.technicianEmail)).limit(1);
	const [owner] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, DEMO.ownerEmail)).limit(1);
	if (!organization || !project || !technician || !owner) {
		logger.info('Employee advance demo skipped: the organization, the demo project or a seed person is missing');
		return;
	}

	const inserted = { employee: 0, task: 0, advances: 0 };
	const employeeId = await ensureEmployee(organization.id, technician.id, inserted);
	inserted.task = await ensureTask(project.id, technician.id);
	inserted.advances += await ensureAdvance({
		organizationId: organization.id,
		code: DEMO.ownAdvanceCode,
		employeeId,
		projectId: project.id,
		amount: 1_500_000_00,
		purpose: 'Demo M09-7: transport dan konsumsi pemasangan reader',
		requestedBy: technician.id,
	});
	inserted.advances += await ensureAdvance({
		organizationId: organization.id,
		code: DEMO.ownerAdvanceCode,
		employeeId,
		projectId: project.id,
		amount: 750_000_00,
		purpose: 'Demo M09-7: dibuat Pemilik untuk Fahri (persetujuan sendiri)',
		requestedBy: owner.id,
	});
	logger.info(inserted, 'Employee advance demo seeded');
}

/** Fahri's employee row: reuses the one on his login, else inserts it. */
async function ensureEmployee(organizationId: string, userId: string, inserted: { employee: number }): Promise<string> {
	const [existing] = await drizzleDB
		.select({ id: employees.id })
		.from(employees)
		.where(and(eq(employees.userId, userId), isNull(employees.deletedAt)))
		.limit(1);
	if (existing) return existing.id;
	const now = new Date();
	const [created] = await drizzleDB
		.insert(employees)
		.values({
			organizationId,
			userId,
			employeeCode: DEMO.employeeCode,
			fullName: 'Fahri',
			email: DEMO.technicianEmail,
			employmentStatus: 'active',
			employmentType: 'permanent',
			workType: 'onsite',
			placement: 'field',
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: employees.id });
	inserted.employee = 1;
	return created!.id;
}

/** Fahri's open task on the demo project. Returns 1 when inserted. */
async function ensureTask(projectId: string, userId: string): Promise<number> {
	const [existing] = await drizzleDB
		.select({ id: tasks.id })
		.from(tasks)
		.where(and(eq(tasks.projectId, projectId), eq(tasks.title, DEMO.taskTitle), isNull(tasks.deletedAt)))
		.limit(1);
	if (existing) return 0;
	const now = new Date();
	await drizzleDB.insert(tasks).values({
		projectId,
		position: 50,
		title: DEMO.taskTitle,
		stage: 'installation',
		assigneeEmployeeId: await employeeOfUser(userId),
		status: 'in_progress',
		createdBy: userId,
		createdAt: now,
		updatedAt: now,
	});
	return 1;
}

/** One submitted advance on its demo code. Returns 1 when inserted. */
async function ensureAdvance(input: {
	organizationId: string;
	code: string;
	employeeId: string;
	projectId: string;
	amount: number;
	purpose: string;
	requestedBy: string;
}): Promise<number> {
	const [existing] = await drizzleDB
		.select({ id: employeeAdvances.id })
		.from(employeeAdvances)
		.where(and(eq(employeeAdvances.organizationId, input.organizationId), eq(employeeAdvances.code, input.code)))
		.limit(1);
	if (existing) return 0;
	const submittedAt = new Date(Date.now() - DAY_MS);
	await drizzleDB.insert(employeeAdvances).values({
		...input,
		settledAmount: 0,
		currencyCode: 'IDR',
		requestDate: businessDate(-1),
		status: 'submitted',
		submittedAt,
		createdAt: submittedAt,
		updatedAt: submittedAt,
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
