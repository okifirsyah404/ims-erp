import { and, eq, isNull, sql } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { organizations } from '../../../drizzle/schemas/auth.schema';
import { employees } from '../../../drizzle/schemas/human-resource.schema';
import {
	DEFAULT_ATTENDANCE_RADIUS_METERS,
	projectSites,
	projects,
} from '../../../drizzle/schemas/project.schema';
import { address } from '../../../drizzle/schemas/location.schema';
import { tasks } from '../../../drizzle/schemas/task.schema';
import { SEED_ORGANIZATION_SLUG } from './organization.seeder';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** Deterministic anchor of the demo project; a re-run finds it by this code. */
export const DEMO_PROJECT_CODE = 'PRJ-DEMO-001';

/** Jakarta coordinates a phone in the office would report (Monas area). */
const SITE_POINT = { latitude: '-6.1753920', longitude: '106.8271530' };

/**
 * Radius snapshot of the seeded check-ins: the project radius of the demo
 * project (DB-3-3 default, 50 m); the company-wide 100 m setting is gone.
 */
export const DEMO_SITE_RADIUS_METERS = DEFAULT_ATTENDANCE_RADIUS_METERS;

/**
 * DB-3-3 (ERP-0330): the two sites of the demo project, anchored by label.
 * The office follows the project radius; the warehouse about 1 km away has
 * its own 150 m radius.
 */
const DEMO_SITES = [
	{
		label: 'Kantor Demo',
		addressLine: 'Jl. Medan Merdeka Barat No. 1, Jakarta Pusat',
		point: SITE_POINT,
		radiusMeters: null,
	},
	{
		label: 'Gudang Demo',
		addressLine: 'Jl. Kebon Sirih No. 10, Jakarta Pusat',
		point: { latitude: '-6.1844000', longitude: '106.8295000' },
		radiusMeters: 150,
	},
] as const;

/**
 * Ensures the demo sites of a project: a site row per label, each with its
 * own `location.addresses` row (owner `project`, tag `site`; the first
 * address of the project also gets `default`). Idempotent on the label.
 *
 * @returns How many sites were inserted
 */
async function ensureDemoSites(projectId: string, now: Date): Promise<number> {
	let inserted = 0;
	for (const spec of DEMO_SITES) {
		const [site] = await drizzleDB
			.select({ id: projectSites.id })
			.from(projectSites)
			.where(and(eq(projectSites.projectId, projectId), eq(projectSites.label, spec.label), isNull(projectSites.deletedAt)))
			.limit(1);
		if (site) continue;
		const [hasDefault] = await drizzleDB
			.select({ id: address.id })
			.from(address)
			.where(
				and(
					eq(address.ownerType, 'project'),
					eq(address.ownerId, projectId),
					isNull(address.deletedAt),
					sql`'default' = ANY(${address.tags})`,
				),
			)
			.limit(1);
		const [row] = await drizzleDB
			.insert(address)
			.values({
				ownerType: 'project',
				ownerId: projectId,
				tags: hasDefault ? ['site'] : ['default', 'site'],
				label: spec.label,
				addressLine: spec.addressLine,
				latitude: spec.point.latitude,
				longitude: spec.point.longitude,
				// The indexed spatial source; `latitude`/`longitude` are the display mirror.
				point: { x: Number(spec.point.longitude), y: Number(spec.point.latitude) },
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: address.id });
		await drizzleDB.insert(projectSites).values({
			projectId,
			addressId: row!.id,
			label: spec.label,
			attendanceRadiusMeters: spec.radiusMeters,
			isActive: true,
			createdAt: now,
			updatedAt: now,
		});
		inserted += 1;
	}
	return inserted;
}

/** The demo project's office site (the one the seeded check-ins were made at), or `null`. */
export async function demoOfficeSiteId(projectId: string): Promise<string | null> {
	const [site] = await drizzleDB
		.select({ id: projectSites.id })
		.from(projectSites)
		.where(and(eq(projectSites.projectId, projectId), eq(projectSites.label, DEMO_SITES[0].label), isNull(projectSites.deletedAt)))
		.limit(1);
	return site?.id ?? null;
}

/**
 * Seeds one project an employee can actually open in the portal (Phase B).
 *
 * @remarks
 * Phase B's field attendance needs a project with a **site point** and a PIC
 * that is also a linked employee, and neither existed in the seed: the portal
 * had nothing to list. This creates the smallest complete fixture:
 *
 * - one active project at the `installation` stage (installation started two
 *   days ago, DB-3-5), radius 50 m (the column default), PIC = the first
 *   seeded employee with a login;
 * - two sites with points (DB-3-3): the office follows the project radius,
 *   the warehouse has its own 150 m radius;
 * - one open task assigned to that same user (own-task status can be tried).
 *
 * Idempotent on `project.projects.code`; if no linked employee exists yet the
 * seeder skips (it runs after `seedHrEmployees`).
 */
export async function seedDemoProject(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Demo project seeding skipped in production');
		return;
	}

	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	if (!organization) {
		logger.info('Demo project seeding skipped: no seeded organization');
		return;
	}

	const [person] = await drizzleDB
		.select({ id: employees.id, userId: employees.userId, fullName: employees.fullName })
		.from(employees)
		.where(
			and(
				eq(employees.organizationId, organization.id),
				isNull(employees.deletedAt),
				eq(employees.employmentStatus, 'active'),
			),
		)
		.limit(1);
	if (!person?.userId) {
		logger.info('Demo project seeding skipped: no employee with a login yet');
		return;
	}

	const installationStartedAt = new Date(Date.now() - 2 * 24 * 3_600_000);
	const [existing] = await drizzleDB
		.select({ id: projects.id, installationStartedAt: projects.installationStartedAt })
		.from(projects)
		.where(and(eq(projects.code, DEMO_PROJECT_CODE), isNull(projects.deletedAt)))
		.limit(1);
	if (existing) {
		// ERP-0330: projects seeded before sites and the installation period get them now.
		const now = new Date();
		const sites = await ensureDemoSites(existing.id, now);
		let period = 0;
		if (!existing.installationStartedAt) {
			await drizzleDB.update(projects).set({ installationStartedAt, updatedAt: now }).where(eq(projects.id, existing.id));
			period = 1;
		}
		logger.info({ projectId: existing.id, sites, period }, 'Demo project already seeded; sites and installation period ensured');
		return;
	}

	const now = new Date();
	const [project] = await drizzleDB
		.insert(projects)
		.values({
			code: DEMO_PROJECT_CODE,
			orderCode: 'DEMO-SO-001',
			customerName: 'PT Pelanggan Demo',
			title: 'Instalasi Demo Portal Karyawan',
			contractValue: 0,
			picUserId: person.userId,
			stage: 'installation',
			installationStartedAt,
			status: 'active',
			createdAt: now,
			updatedAt: now,
		})
		.returning({ id: projects.id });

	await ensureDemoSites(project!.id, now);

	await drizzleDB.insert(tasks).values({
		projectId: project!.id,
		title: 'Cek panel lantai 1',
		stage: 'installation',
		position: 0,
		assigneeEmployeeId: person.id,
		status: 'todo',
		createdAt: now,
		updatedAt: now,
	});

	logger.info(
		{ projectId: project!.id, pic: person.fullName, radius: DEMO_SITE_RADIUS_METERS },
		'Demo project seeded',
	);
}
