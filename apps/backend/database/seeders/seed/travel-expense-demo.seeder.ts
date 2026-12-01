/**
 * M09-19 demo data for travel costs (dev only).
 *
 * @remarks
 * - Settings -> Travel of the seed organization: meal allowance Rp 50.000 in
 *   town and Rp 100.000 out of town (BP-2); limits hotel Rp 400.000 per
 *   night, transport Rp 300.000 per day, travel ticket Rp 2.000.000 per line
 *   (BP-4). Inserted only when the organization has no live travel settings
 *   / no live limit for the category, so values the owner changed survive a
 *   reseed.
 * - One travel claim of Fahri on `PRJ-DEMO-001`, submitted from the portal
 *   (BP-1 b): a hotel night of Rp 500.000 over the limit with its reason and
 *   a toll line under it. It waits for the owner in the expense claims list;
 *   approving it posts the journal and the project costs, so nothing is
 *   approved here. The lines carry no receipt file (the seeder does not
 *   upload to object storage); new claims from the portal do.
 *
 * Needs the employee advance demo first (Fahri's employee row). The expense
 * account is the `'*'` `project_cogs` rule (5-1200 HPP Proyek), as the
 * service would resolve it. Idempotent: settings on the organization, limits
 * on their category, the claim on its demo code (outside the numbering
 * series). A second run inserts nothing.
 */
import { and, eq, isNull } from 'drizzle-orm';
import pino from 'pino';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import { organizations, users } from '../../../drizzle/schemas/auth.schema';
import { expenseClaimItems, expenseClaims, travelLimits, travelSettings } from '../../../drizzle/schemas/finance.schema';
import { employees } from '../../../drizzle/schemas/human-resource.schema';
import { projects } from '../../../drizzle/schemas/project.schema';
import { DEFAULT_POSTING_RULE_CODES } from '../../../src/app/finance/constants/posting-roles';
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
	claimCode: 'DEMO/EC/M0919/0001',
} as const;

const LIMITS = [
	{ travelCategory: 'accommodation', unit: 'per_night', limitAmount: 400_000_00 },
	{ travelCategory: 'transport', unit: 'per_day', limitAmount: 300_000_00 },
	{ travelCategory: 'travel_ticket', unit: 'per_line', limitAmount: 2_000_000_00 },
] as const;

const DAY_MS = 86_400_000;

/** Jakarta business date `offset` days from today. */
function businessDate(offset: number): string {
	return new Date(Date.now() + 7 * 3_600_000 + offset * DAY_MS).toISOString().slice(0, 10);
}

/** Dev only; skipped when the organization, the demo project or the seed people are missing. */
export async function seedTravelExpenseDemo(): Promise<void> {
	if (isProductionEnv()) {
		logger.info('Travel expense demo skipped in production');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	const [owner] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, DEMO.ownerEmail)).limit(1);
	if (!organization || !owner) {
		logger.info('Travel expense demo skipped: the organization or the owner is missing');
		return;
	}
	const inserted = { settings: 0, limits: 0, claims: 0 };
	const now = new Date();

	const [settings] = await drizzleDB
		.select({ id: travelSettings.id })
		.from(travelSettings)
		.where(and(eq(travelSettings.organizationId, organization.id), isNull(travelSettings.deletedAt)))
		.limit(1);
	if (!settings) {
		await drizzleDB.insert(travelSettings).values({
			organizationId: organization.id,
			mealAllowanceInTown: 50_000_00,
			mealAllowanceOutOfTown: 100_000_00,
			updatedBy: owner.id,
			createdAt: now,
			updatedAt: now,
		});
		inserted.settings = 1;
	}
	for (const limit of LIMITS) {
		const [existing] = await drizzleDB
			.select({ id: travelLimits.id })
			.from(travelLimits)
			.where(
				and(
					eq(travelLimits.organizationId, organization.id),
					eq(travelLimits.travelCategory, limit.travelCategory),
					isNull(travelLimits.deletedAt),
				),
			)
			.limit(1);
		if (existing) continue;
		await drizzleDB.insert(travelLimits).values({ organizationId: organization.id, ...limit, updatedBy: owner.id, createdAt: now, updatedAt: now });
		inserted.limits += 1;
	}

	inserted.claims = await ensureClaim(organization.id);
	logger.info(inserted, 'Travel expense demo seeded');
}

/** Fahri's submitted travel claim with one line over the hotel limit. Returns 1 when inserted. */
async function ensureClaim(organizationId: string): Promise<number> {
	const [existing] = await drizzleDB
		.select({ id: expenseClaims.id })
		.from(expenseClaims)
		.where(and(eq(expenseClaims.organizationId, organizationId), eq(expenseClaims.code, DEMO.claimCode)))
		.limit(1);
	if (existing) return 0;
	const [technician] = await drizzleDB.select({ id: users.id }).from(users).where(eq(users.email, DEMO.technicianEmail)).limit(1);
	const [employee] = technician
		? await drizzleDB
				.select({ id: employees.id })
				.from(employees)
				.where(and(eq(employees.userId, technician.id), isNull(employees.deletedAt)))
				.limit(1)
		: [];
	const [project] = await drizzleDB
		.select({ id: projects.id })
		.from(projects)
		.where(and(eq(projects.code, DEMO_PROJECT_CODE), isNull(projects.deletedAt)))
		.limit(1);
	if (!technician || !employee || !project) {
		logger.info('Travel claim demo skipped: Fahri, his employee row or the demo project is missing');
		return 0;
	}
	const account = DEFAULT_POSTING_RULE_CODES.project_cogs ?? '5-1200';
	const tripDate = businessDate(-3);
	const submittedAt = new Date(Date.now() - DAY_MS);
	const lines = [
		{
			expenseDate: tripDate,
			categoryCode: account,
			description: 'Demo M09-19: hotel dekat lokasi, 1 malam',
			amount: 500_000_00,
			travelCategory: 'accommodation' as const,
			transportKind: null,
			nights: 1,
			isOverLimit: true,
			limitAmount: 400_000_00,
			overLimitReason: 'Hotel lain di sekitar lokasi penuh karena ada acara kota',
		},
		{
			expenseDate: tripDate,
			categoryCode: account,
			description: 'Demo M09-19: tol Cipularang pulang-pergi',
			amount: 120_000_00,
			travelCategory: 'transport' as const,
			transportKind: 'toll' as const,
			nights: null,
			isOverLimit: false,
			limitAmount: 300_000_00,
			overLimitReason: null,
		},
	];
	await drizzleDB.transaction(async (tx) => {
		const [claim] = await tx
			.insert(expenseClaims)
			.values({
				organizationId,
				code: DEMO.claimCode,
				employeeId: employee.id,
				projectId: project.id,
				claimDate: businessDate(-1),
				totalAmount: lines.reduce((sum, line) => sum + line.amount, 0),
				currencyCode: 'IDR',
				status: 'submitted',
				submittedBy: technician.id,
				submittedAt,
				notes: 'Demo M09-19: klaim perjalanan dari portal (menunggu persetujuan Pemilik)',
				createdAt: submittedAt,
				updatedAt: submittedAt,
			})
			.returning({ id: expenseClaims.id });
		await tx.insert(expenseClaimItems).values(
			lines.map((line) => ({
				...line,
				organizationId,
				expenseClaimId: claim!.id,
				taxAmount: 0,
				currencyCode: 'IDR',
				createdAt: submittedAt,
				updatedAt: submittedAt,
			})),
		);
	});
	return 1;
}
