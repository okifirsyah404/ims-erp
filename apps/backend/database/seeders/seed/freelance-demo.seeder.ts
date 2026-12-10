import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { organizations } from '../../../drizzle/schemas/auth.schema';
import { employees } from '../../../drizzle/schemas/human-resource.schema';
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

/** Anchor of the demo freelancer (B-45): a code outside the EMP numbering series. */
const DEMO_FREELANCE_CODE = 'DEMO-B45-FL';
/** Rp 200.000 per valid day (integer IDR minor units, ADR-0002). */
const DAILY_RATE = 20_000_000;

/** Jakarta business date `days` from today. */
function businessDate(days: number): string {
	return new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * One freelance field technician paid per day, with accepted site check-ins
 * on the demo project, for the B-45 screens (KL-3, KL-4).
 *
 * @remarks
 * - Dev only; idempotent on {@link DEMO_FREELANCE_CODE} (the check-ins are
 *   written with the employee, once).
 * - In the seed organization (so HR can edit it) and without a login: the
 *   freelance pay recap and the employee pages show it; assigning it a
 *   project task needs a login (invite it from the employee page).
 * - Three accepted check-ins (inside the radius) on the three days before
 *   today on `PRJ-DEMO-001`; the recap shows 3 valid days × Rp 200.000 until
 *   daily reports (B-44) also count. Skipped until the demo project exists.
 */
export async function seedFreelanceDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Freelance demo skipped in production');
		return;
	}
	const [existing] = await drizzleDB
		.select({ id: employees.id })
		.from(employees)
		.where(and(eq(employees.employeeCode, DEMO_FREELANCE_CODE), isNull(employees.deletedAt)))
		.limit(1);
	if (existing) {
		logger.info({ inserted: 0 }, 'Freelance demo already seeded');
		return;
	}
	const [project] = await drizzleDB
		.select({ id: projects.id, picUserId: projects.picUserId })
		.from(projects)
		.where(and(eq(projects.code, DEMO_PROJECT_CODE), isNull(projects.deletedAt)))
		.limit(1);
	if (!project?.picUserId) {
		logger.info('Freelance demo skipped: the demo project is not seeded yet');
		return;
	}

	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	if (!organization) return;

	const now = new Date();
	const [employee] = await drizzleDB
		.insert(employees)
		.values({
			organizationId: organization.id,
			employeeCode: DEMO_FREELANCE_CODE,
			fullName: 'Demo Teknisi Freelance (B-45)',
			employmentStatus: 'active',
			employmentType: 'freelance',
			workType: 'onsite',
			placement: 'field',
			freelanceRateType: 'daily',
			freelanceDailyRate: DAILY_RATE,
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: employees.id });

	// Accepted check-ins: the device owner is the project PIC (the column needs a login), the employee is the freelancer.
	const demoSiteId = await demoOfficeSiteId(project.id);
	await drizzleDB.insert(siteAttendances).values(
		[-3, -2, -1].map((offset) => {
			const at = new Date(`${businessDate(offset)}T08:05:00+07:00`);
			return {
				organizationId: organization.id,
				projectId: project.id,
				employeeId: employee!.id,
				userId: project.picUserId!,
				businessDate: businessDate(offset),
				checkInAt: at,
				latitude: '-6.1753920',
				longitude: '106.8271530',
				distanceMeters: '32.00',
				radiusMeters: DEMO_SITE_RADIUS_METERS,
				// ERP-0330: measured against the demo office site.
				siteId: demoSiteId,
				status: 'verified' as const,
				selfieKey: 'demo/b45/selfie-placeholder.jpg',
				selfieContentType: 'image/jpeg',
				note: 'Demo B-45',
				// B-48 (BP-2): picked at check-in; three out-of-town days for the meal allowance.
				mealZone: 'out_of_town' as const,
				createdAt: now,
				updatedAt: now,
			};
		}),
	);
	logger.info({ inserted: 1, checkIns: 3 }, 'Freelance demo seeded');
}
