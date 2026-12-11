import { fakerID_ID as faker } from '@faker-js/faker';
import { type ErpRoleName, withBaseMemberRole } from '@ims-erp/common';
import { and, eq } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import {
	members,
	organizations,
	users,
} from '../../../drizzle/schemas/auth.schema';
import { auth } from '../../../src/providers/better-auth/auth';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '../../../src/providers/better-auth/ac/admin-ac';
import { seedSafeText } from './faker-content';
import { isProductionEnv } from '../../../config/providers/env';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * One test account per person with that person's role mix (K2, P7-4,
 * `rancangan-data-seeder.md` section 3). These are the only seeded members:
 * the per-role `<role>.seed@entragate.local` accounts were dropped in
 * ERP-0332 because UAT uses the per-person accounts only. The initial admin
 * (`owner`) comes from organization.seeder.ts; `investor` and `customer` are
 * application roles (ADR-0018) and are never seeded as members.
 */
export type TPersonSeedEntry = {
	/** Anchor slug: `<slug>.seed@example.com` / `<slug>_seed`. */
	slug: string;
	name: string;
	roles: readonly ErpRoleName[];
	/**
	 * Application (global) role on `user.role`, beside the organization
	 * roles. Absent means the Better Auth default `user`.
	 */
	appRole?: typeof GLOBAL_ADMIN_ROLE;
};

export const PERSON_SEED_CONFIG: readonly TPersonSeedEntry[] = [
	// ERP-0264: Aqim is also the application admin
	// (`rancangan-data-seeder.md` section 3: "Pemilik, SDM, admin aplikasi").
	{ slug: 'aqim', name: 'Aqim (uji)', roles: ['owner', 'hr'], appRole: GLOBAL_ADMIN_ROLE },
	{ slug: 'bella', name: 'Bella (uji)', roles: ['finance'] },
	// ERP-0332: Agus MD dropped (he is an investor, not a sales member).
	{
		slug: 'bilal',
		name: 'Bilal (uji)',
		// ERP-0332 (K2c revised 2026-12-11): Bilal also holds purchasing, so
		// someone besides Aqim can add items, suppliers and POs.
		roles: ['sales', 'warehouse', 'customer_service', 'marketing', 'purchasing'],
	},
	{
		slug: 'agus',
		name: 'Agus (uji)',
		roles: ['project_manager', 'technician', 'warehouse'],
	},
	{ slug: 'dafrin', name: 'Dafrin (uji)', roles: ['freelancer'] },
	{ slug: 'oki', name: 'Oki (uji)', roles: ['freelancer'] },
	// M06-1: Teknisi + Anggota (the base `member` role is added for everyone).
	// Last in the list so the accounts above keep their faker content.
	{ slug: 'fahri', name: 'Fahri (uji)', roles: ['technician'] },
	// PK-10: a freelancer with a login (portal menu without leave or payslips).
	{ slug: 'ade', name: 'Ade (uji)', roles: ['freelancer'] },
	// ERP-0332: Jamil runs projects and operations.
	{ slug: 'jamil', name: 'Jamil (uji)', roles: ['project_manager', 'operations_manager'] },
];

/**
 * Deterministic faker seed for seed-account content generation.
 *
 * @remarks
 * Identity fields (email, username, password) are fixed anchors and carry
 * seeder idempotency; faker only fills content (`name`, `bio`, `phone`).
 * Seeding faker makes those stable across runs, so the existence guards stay
 * no-ops on re-runs. Change only together with a fresh database (see the
 * `faker` skill).
 */
const FAKER_SEED = 20261103;

/**
 * Generates the fake contact content for one seed account.
 *
 * @remarks
 * The phone is derived deterministically from the account's email anchor
 * (not the loop position, which changes when {@link PERSON_SEED_CONFIG}
 * changes) using a distinct `+62 899` prefix. That namespace cannot
 * collide with any historical `+62 811` row, and the email hash is unique
 * per account — so the unique `users_phone_live_idx` index can never be
 * violated regardless of config edits or re-seeding order.
 */
function seedAccountContent(email: string): {
	name: string;
	bio: string;
	phone: string;
} {
	let hash = 0;
	for (const character of email) {
		hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
	}
	return {
		// Text goes through seedSafeText: faker emits occasional emoji/
		// multi-byte characters a WIN1252-encoded dev database cannot store
		// (see faker-content.ts).
		name: seedSafeText(faker.person.fullName()),
		bio: seedSafeText(faker.person.bio()),
		phone: `+62899${String(hash % 1_000_000_000).padStart(9, '0')}`,
	};
}

/**
 * Idempotent per-person account seeder: login-capable accounts from
 * {@link PERSON_SEED_CONFIG}, added to the Entragate organization with each
 * person's roles.
 *
 * - Accounts are created via the Better Auth API (hashing/username
 *   normalization match real sign-up); membership via `auth.api.addMember`.
 * - Identity fields are fixed anchors (`<slug>.seed@example.com`,
 *   `<slug>_seed`, `<slug>123456`); faker fills content (`bio`, `phone`)
 *   deterministically under `FAKER_SEED`. `phone` is written directly via
 *   Drizzle (`input: false` additionalField owned by the user-management
 *   module).
 * - Existence check is the membership row itself: an existing account
 *   without membership is joined; both present means skip. Existing
 *   accounts are reused as-is (password/name/phone never reset).
 * - Passwords are deterministic dev-only values (`<slug>123456`, e.g.
 *   `bella123456`); never logged. Re-runs never reset passwords.
 * - Missing organization is a no-op, not an error: in production the
 *   organization seeder is skipped by design (ADR-0007) and seeding must not
 *   abort the remaining seeders.
 */
export async function seedOrganizationMembers(): Promise<void> {
	// Dev-only: the accounts have guessable passwords (`<slug>123456`). Since
	// ADR-0012 the organization also exists in production, so the guard can no
	// longer rely on a missing organization.
	if (isProductionEnv()) {
		logger.info('Production environment; skipping seed accounts');
		return;
	}
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, 'entragate'))
		.limit(1);

	if (!organization) {
		logger.info(
			'Organization "entragate" not found (organization seeding skipped); skipping seed accounts',
		);
		return;
	}

	const created = await addSeedMembersTo(organization.id);

	logger.info(
		{ created, requested: PERSON_SEED_CONFIG.length },
		'Seed account seeding complete',
	);
}

/**
 * Adds seed accounts to an organization per the given configuration.
 *
 * @param organizationId - Target organization
 * @returns number of memberships created
 *
 * @remarks
 * Extracted from the seeder so seeded accounts can also be joined to
 * additional organizations (ADR-0007). Accounts are global-unique users, so
 * the same account may hold a membership in several organizations; the
 * existence check is the `(organizationId, userId)` membership row.
 */
export async function addSeedMembersTo(
	organizationId: string,
): Promise<number> {
	// Fixed faker seed: content fields (bio) are deterministic, so re-runs
	// and fresh databases produce identical accounts (see the `faker` skill).
	// Identity anchors (email, username, password) and the email-derived
	// phone are faker-independent.
	faker.seed(FAKER_SEED);

	let created = 0;
	for (const person of PERSON_SEED_CONFIG) {
		const identity = {
			email: `${person.slug}.seed@example.com`,
			username: `${person.slug}_seed`,
		};
		const content = { ...seedAccountContent(identity.email), name: person.name };
		created += await upsertSeedMember(
			organizationId,
			person.slug,
			person.roles,
			identity,
			content,
			`${person.slug}123456`,
			person.appRole,
		);
	}
	return created;
}

/**
 * Creates (or reuses) one seed account and joins it to the organization.
 * Returns 1 when a membership was created, 0 when it already existed.
 *
 * @remarks
 * The membership carries the base `member` role plus the given roles
 * (P7-4), the same shape the backend writes for every member. An `appRole`
 * is ensured on `user.role` for new and reused accounts alike, so an
 * existing database picks it up on the next seed run (ERP-0264). The
 * membership role list is ensured the same way (ERP-0332).
 */
async function upsertSeedMember(
	organizationId: string,
	label: string,
	roles: readonly ErpRoleName[],
	identity: { email: string; username: string },
	content: { name: string; bio: string; phone: string },
	password: string,
	appRole?: typeof GLOBAL_ADMIN_ROLE,
): Promise<number> {
	const [existingUser] = await drizzleDB
		.select({ id: users.id, role: users.role })
		.from(users)
		.where(eq(users.email, identity.email))
		.limit(1);

	const userId =
		existingUser?.id ??
		(
			await auth.api.createUser({
				body: {
					email: identity.email,
					name: content.name,
					password,
					data: {
						username: identity.username,
						displayUsername: identity.username,
						// `bio` is an input-allowed additionalField; `phone` is
						// `input: false` and is written directly below (the
						// user-management module owns that column via Drizzle).
						bio: content.bio,
					} as Record<string, unknown>,
				},
			})
		).user.id;

	if (existingUser) {
		logger.info(
			{ account: label, userId, organizationId },
			'Seed account already exists; reusing (password/phone NOT reset)',
		);
	} else {
		// `phone` is an `input: false` additionalField: Better Auth's API
		// surface does not accept it, so the seeder writes the column
		// directly — the same ownership rule the user-management module
		// applies (set via Drizzle, never via the auth API).
		await drizzleDB
			.update(users)
			.set({ phone: content.phone })
			.where(eq(users.id, userId));
	}

	if (appRole && !hasAppRole(existingUser?.role, appRole)) {
		// The application role replaces the default `user`. Written directly,
		// like the auth seeder's admin: `admin()` role changes need an acting
		// admin session the seeder does not have.
		await drizzleDB
			.update(users)
			.set({ role: appRole })
			.where(eq(users.id, userId));
		logger.info(
			{ account: label, userId, appRole },
			'Application role set on seed account',
		);
	}

	const [existingMember] = await drizzleDB
		.select({ id: members.id, role: members.role })
		.from(members)
		.where(
			and(
				eq(members.organizationId, organizationId),
				eq(members.userId, userId),
			),
		)
		.limit(1);

	const role = withBaseMemberRole(roles).join(',');

	if (existingMember) {
		// ERP-0332: a changed role mix in PERSON_SEED_CONFIG reaches existing
		// databases on the next run (like `appRole` above). Written directly:
		// `updateMemberRole` needs an acting owner session, and an `owner`
		// grant would be refused by the escalation hook.
		if (existingMember.role !== role) {
			await drizzleDB
				.update(members)
				.set({ role })
				.where(eq(members.id, existingMember.id));
			logger.info(
				{ account: label, userId, organizationId, role },
				'Seed account roles updated',
			);
		} else {
			logger.info(
				{ account: label, userId, organizationId },
				'Seed account already a member; skipping',
			);
		}
		return 0;
	}

	if (roles.includes('owner')) {
		// Better Auth's escalation hook refuses an `owner` grant without an
		// acting owner session, so a seeded co-owner is written directly (the
		// organization seeder does the same for the first owner).
		await drizzleDB.insert(members).values({
			id: crypto.randomUUID(),
			organizationId,
			userId,
			role,
			createdAt: new Date(),
		});
	} else {
		// Custom ERP roles are registered server-side via `erpRoles`; the
		// inferred endpoint type only knows built-in literals, hence the cast.
		await auth.api.addMember({
			body: {
				organizationId,
				userId,
				role: role as 'member',
			},
		});
	}
	logger.info(
		{ account: label, userId, organizationId },
		'Seed account added to organization',
	);
	return 1;
}
