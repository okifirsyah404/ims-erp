import { describe, expect, mock, test } from 'bun:test';

// organizationNameFor() dynamically imports the Better Auth instance, whose
// $context needs Postgres. Mock it so unit tests never touch a database.
mock.module('@providers/better-auth/auth', () => ({
	auth: {
		// ponytail: minimal stub — tests only exercise the failure path
		// (catch -> null), never a successful adapter read.
		// Accessing $context throws synchronously; the service's catch turns
		// it into a null org name (the only path unit tests exercise).
		get $context() {
			throw new Error('no db in unit tests');
		},
	},
}));
import type { TUserInvitationSelect } from '../../drizzle/schemas/auth.schema';
import type { TUserSelect } from '../../drizzle/schemas/auth.schema';
import type { IInvitationRepository } from '../../src/app/user/contracts/invitation.repository.interface';
import type { IUserManagementRepository } from '../../src/app/user/contracts/user-management.repository.interface';
import type { IInvitationMailer } from '../../src/app/user/contracts/invitation-mailer.gateway.interface';
import type { IUserManagementAuthGateway } from '../../src/app/user/contracts/user-management-auth.gateway.interface';
import type { AuditService } from '../../src/app/audit/services/audit.service';
import type { ExportedNotificationService } from '../../src/app/notification/services/exported-notification.service';
import {
	InvalidInvitationError,
	InvitationNotFoundError,
	InvitationPendingExistsError,
} from '../../src/app/user/errors/invitation.errors';
import {
	InvitationService,
	type TActor,
} from '../../src/app/user/services/invitation.service';
import { claimInvitationSchema } from '../../src/app/user/contracts/invitation.contract';
import { hashToken } from '../../src/app/user/utils/token';

/**
 * Unit tests for the invitation pipeline's tenant rules and the claim phone
 * contract. Every dependency is a mock — no database, mailer, queue or Better
 * Auth context is touched.
 */

const ORG_A = 'org-a';
const ORG_B = 'org-b';
const ACTOR: TActor = {
	userId: 'actor-1',
	email: 'actor@example.com',
	ip: null,
	userAgent: 'bun-test',
};

function makeInvitation(
	overrides: Partial<TUserInvitationSelect> = {},
): TUserInvitationSelect {
	return {
		id: 'inv-1',
		type: 'org',
		email: 'invitee@example.com',
		name: 'Invitee',
		organizationId: ORG_A,
		orgRole: 'member',
		tokenHash: 'hash',
		status: 'pending',
		invitedBy: ACTOR.userId,
		expiresAt: new Date(Date.now() + 60_000),
		resentCount: 0,
		deliveryFailed: false,
		claimedAt: null,
		deletedAt: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		...overrides,
	};
}

function makeUser(overrides: Partial<TUserSelect> = {}): TUserSelect {
	return {
		id: 'user-1',
		name: 'Invitee',
		email: 'invitee@example.com',
		emailVerified: false,
		image: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		role: 'user',
		banned: false,
		banReason: null,
		banExpires: null,
		bio: null,
		username: null,
		displayUsername: null,
		deletedAt: null,
		status: 'pending',
		phone: null,
		claimedAt: null,
		gender: null,
		birthDate: null,
		birthPlace: null,
		maritalStatus: null,
		...overrides,
	};
}

function makeService(
	options: {
		pending?: TUserInvitationSelect | null;
		invitation?: TUserInvitationSelect | null;
		user?: TUserSelect | null;
		/** The single live organization (K12); `null` = none or several. */
		soleOrganizationId?: string | null;
	} = {},
) {
	const invitations = {
		findById: mock(() => Promise.resolve(options.invitation ?? null)),
		findPendingByEmail: mock(() => Promise.resolve(options.pending ?? null)),
		findByTokenHash: mock(() => Promise.resolve(null)),
		list: mock(() => Promise.resolve({ data: [], meta: {} })),
		create: mock((input: Partial<TUserInvitationSelect>) =>
			Promise.resolve(makeInvitation({ ...input, id: 'inv-new' })),
		),
		updateToken: mock(() => Promise.resolve()),
		markStatus: mock(() => Promise.resolve()),
		delete: mock(() => Promise.resolve()),
		setDeliveryFailed: mock(() => Promise.resolve()),
	};
	const users = {
		findById: mock(() => Promise.resolve(options.user ?? null)),
		findByEmail: mock(() => Promise.resolve(options.user ?? null)),
		findAnyByEmail: mock(() => Promise.resolve(null)),
		createPendingUser: mock(() => Promise.resolve({ id: 'user-new' })),
		renamePendingUser: mock(() => Promise.resolve()),
		restore: mock(() => Promise.resolve()),
		delete: mock(() => Promise.resolve()),
	};
	const mailer = { sendInvite: mock(() => Promise.resolve()) };
	const slugResolver = {
		resolveIdBySlug: mock(() => Promise.resolve('org-a')),
		resolveSoleOrganizationId: mock(() =>
			Promise.resolve(
				options.soleOrganizationId === undefined ? ORG_A : options.soleOrganizationId,
			),
		),
	};
	const gateway = {};
	const audit = { record: mock(() => Promise.resolve()) };
	const notifications = { notify: mock(() => Promise.resolve()) };

	const service = new InvitationService(
		invitations as unknown as IInvitationRepository,
		users as unknown as IUserManagementRepository,
		gateway as unknown as IUserManagementAuthGateway,
		mailer as unknown as IInvitationMailer,
		slugResolver as unknown as import('../../src/app/user/contracts/organization-slug-resolver.port').IOrganizationSlugResolverPort,
		audit as unknown as AuditService,
		notifications as unknown as ExportedNotificationService,
	);
	return { service, invitations, users, mailer, audit, slugResolver, notifications };
}

describe('InvitationService — tenant rules on the overwrite path', () => {
	test('rejects a pending invitation owned by another organization', async () => {
		const { service, invitations } = makeService({
			pending: makeInvitation({ organizationId: ORG_B }),
		});

		await expect(
			service.invite(
				{
					email: 'invitee@example.com',
					name: 'Invitee',
					organizationId: ORG_A,
					organizationRoles: ['member'],
				},
				ACTOR,
			),
		).rejects.toBeInstanceOf(InvitationPendingExistsError);
		// Rejection happens before any write.
		expect(invitations.updateToken).not.toHaveBeenCalled();
	});

	test('adopts the organization context when overwriting an app-level invite', async () => {
		const existing = makeInvitation({
			type: 'app',
			organizationId: null,
			orgRole: null,
		});
		const { service, invitations } = makeService({
			pending: existing,
			invitation: makeInvitation({ type: 'org', organizationId: ORG_A }),
			user: makeUser(),
		});

		const result = await service.invite(
			{
				email: 'invitee@example.com',
				name: 'Invitee',
				organizationId: ORG_A,
				organizationRoles: ['finance'],
			},
			ACTOR,
		);

		expect(result.overwritten).toBe(true);
		expect(invitations.updateToken).toHaveBeenCalledWith(
			existing.id,
			expect.objectContaining({
				type: 'org',
				organizationId: ORG_A,
				// P7-4: the base `member` role is always stored first.
				orgRole: 'member,finance',
			}),
		);
	});

	test('P7-4: a new org invite stores the base member role plus every picked role', async () => {
		const { service, invitations } = makeService({ user: makeUser() });

		await service.invite(
			{
				email: 'invitee@example.com',
				name: 'Invitee',
				organizationId: ORG_A,
				organizationRoles: ['sales', 'warehouse', 'sales'],
			},
			ACTOR,
		);

		expect(invitations.create).toHaveBeenCalledWith(
			expect.objectContaining({ orgRole: 'member,sales,warehouse' }),
		);
	});

	test('PH-UNDANG: an invite without an organization rejects a pending invite of another organization', async () => {
		const { service, invitations } = makeService({
			pending: makeInvitation({ organizationId: ORG_B }),
		});

		await expect(
			service.invite(
				{ email: 'invitee@example.com', name: 'Invitee' },
				ACTOR,
			),
		).rejects.toBeInstanceOf(InvitationPendingExistsError);
		expect(invitations.updateToken).not.toHaveBeenCalled();
	});

	test('overwrites within the same organization and syncs the pending name', async () => {
		const existing = makeInvitation({ name: 'Old Name' });
		const { service, users } = makeService({
			pending: existing,
			invitation: makeInvitation({ name: 'New Name' }),
			user: makeUser({ name: 'Old Name' }),
		});

		await service.invite(
			{
				email: 'invitee@example.com',
				name: 'New Name',
				organizationId: ORG_A,
				organizationRoles: ['member'],
			},
			ACTOR,
		);

		expect(users.renamePendingUser).toHaveBeenCalledWith(
			'user-1',
			'New Name',
		);
	});
});

describe('InvitationService — single organization (K12, PH-UNDANG)', () => {
	test('an invite without an organization joins the single live organization', async () => {
		const { service, invitations, slugResolver } = makeService();

		await service.invite(
			{
				email: 'invitee@example.com',
				name: 'Invitee',
				organizationRoles: ['sales'],
			},
			ACTOR,
		);

		expect(slugResolver.resolveSoleOrganizationId).toHaveBeenCalledTimes(1);
		expect(invitations.create).toHaveBeenCalledWith(
			expect.objectContaining({
				type: 'org',
				organizationId: ORG_A,
				orgRole: 'member,sales',
			}),
		);
	});

	test('an invite without organization or roles still joins it with the base member role', async () => {
		const { service, invitations } = makeService();

		await service.invite({ email: 'invitee@example.com', name: 'Invitee' }, ACTOR);

		expect(invitations.create).toHaveBeenCalledWith(
			expect.objectContaining({ type: 'org', organizationId: ORG_A, orgRole: 'member' }),
		);
	});

	test('an explicit organization is used as sent, without a lookup', async () => {
		const { service, invitations, slugResolver } = makeService();

		await service.invite(
			{
				email: 'invitee@example.com',
				name: 'Invitee',
				organizationId: ORG_B,
				organizationRoles: ['sales'],
			},
			ACTOR,
		);

		expect(slugResolver.resolveSoleOrganizationId).not.toHaveBeenCalled();
		expect(invitations.create).toHaveBeenCalledWith(
			expect.objectContaining({ organizationId: ORG_B }),
		);
	});

	test('is refused before any write when there is not exactly one live organization', async () => {
		const { service, invitations, users } = makeService({ soleOrganizationId: null });

		await expect(
			service.invite({ email: 'invitee@example.com', name: 'Invitee' }, ACTOR),
		).rejects.toBeInstanceOf(InvalidInvitationError);
		expect(users.createPendingUser).not.toHaveBeenCalled();
		expect(invitations.create).not.toHaveBeenCalled();
	});
});

describe('InvitationService — organization scope on id-targeted actions', () => {
	const scoped = { organizationId: ORG_A };

	test('resend refuses an invitation owned by another organization', async () => {
		const { service, invitations } = makeService({
			invitation: makeInvitation({ organizationId: ORG_B }),
		});

		await expect(
			service.resend('inv-1', ACTOR, scoped),
		).rejects.toBeInstanceOf(InvitationNotFoundError);
		expect(invitations.updateToken).not.toHaveBeenCalled();
	});

	test('cancel refuses an invitation owned by another organization', async () => {
		const { service, invitations } = makeService({
			invitation: makeInvitation({ organizationId: ORG_B }),
		});

		await expect(
			service.cancel('inv-1', ACTOR, scoped),
		).rejects.toBeInstanceOf(InvitationNotFoundError);
		expect(invitations.markStatus).not.toHaveBeenCalled();
	});

	test('delete refuses an invitation owned by another organization', async () => {
		const { service, invitations } = makeService({
			invitation: makeInvitation({ organizationId: ORG_B }),
		});

		await expect(
			service.deleteUnclaimed('inv-1', ACTOR, scoped),
		).rejects.toBeInstanceOf(InvitationNotFoundError);
		expect(invitations.delete).not.toHaveBeenCalled();
	});

	test('resend succeeds inside its own organization', async () => {
		const { service, invitations } = makeService({
			invitation: makeInvitation({ organizationId: ORG_A }),
		});

		await service.resend('inv-1', ACTOR, scoped);

		expect(invitations.updateToken).toHaveBeenCalledTimes(1);
	});

	test('an unscoped (application-admin) caller keeps cross-organization reach', async () => {
		const { service, invitations } = makeService({
			invitation: makeInvitation({ organizationId: ORG_B }),
		});

		await service.resend('inv-1', ACTOR);

		expect(invitations.updateToken).toHaveBeenCalledTimes(1);
	});
});

describe('claimInvitationSchema — phone is E.164', () => {
	// ERP-0121: the personal data is part of the claim body.
	const personal = {
		nationalId: '3201234567890123',
		birthPlace: 'Bandung',
		birthDate: '1995-04-12',
		gender: 'female',
		address: { addressLine: 'Jl. Merdeka 1', villageId: '0190a1b2-0000-7000-8000-0000000000aa', postalCode: '40111' },
	};
	const base = { username: 'invitee_1', password: 'supersecret', personal };

	test('accepts and normalizes a valid international number', () => {
		const parsed = claimInvitationSchema.parse({
			...base,
			phone: '+62 812-3456-7890',
		});
		expect(parsed.phone).toBe('+6281234567890');
	});

	test('ERP-0121: the personal data is required and checked (16-digit NIK, 5-digit postal code)', () => {
		const phone = '+6281234567890';
		expect(claimInvitationSchema.parse({ ...base, phone }).personal.maritalStatus).toBeNull();
		expect(() => claimInvitationSchema.parse({ username: base.username, password: base.password, phone })).toThrow();
		expect(() => claimInvitationSchema.parse({ ...base, phone, personal: { ...personal, nationalId: '123' } })).toThrow();
		expect(() =>
			claimInvitationSchema.parse({ ...base, phone, personal: { ...personal, address: { ...personal.address, postalCode: '4011' } } }),
		).toThrow();
	});

	test('rejects a national number without a country prefix', () => {
		expect(() =>
			claimInvitationSchema.parse({ ...base, phone: '08123456789' }),
		).toThrow();
	});

	test('rejects a number that is not a valid subscriber number', () => {
		expect(() =>
			claimInvitationSchema.parse({ ...base, phone: '+6212' }),
		).toThrow();
	});
});

describe('InvitationService.claim — the invitation is used up (PH-UNDANG-F6)', () => {
	test('marks the invitation accepted after the membership, before the session', async () => {
		const raw = 'raw-claim-token';
		const { service, invitations, users } = makeService({
			user: makeUser(),
		});
		const order: string[] = [];
		Object.assign(invitations, {
			findByTokenHash: mock(() =>
				Promise.resolve(makeInvitation({ tokenHash: hashToken(raw), orgRole: 'member,sales' })),
			),
		});
		Object.assign(users, {
			isUsernameAvailable: mock(() => Promise.resolve(true)),
			isPhoneAvailable: mock(() => Promise.resolve(true)),
			setClaimed: mock(() => Promise.resolve()),
		});
		invitations.markStatus = mock(() => {
			order.push('markStatus');
			return Promise.resolve();
		});
		const gateway = {
			claimCredentials: mock(() => Promise.resolve()),
			attachMembership: mock(() => {
				order.push('attachMembership');
				return Promise.resolve('Entragate');
			}),
			createSession: mock(() => {
				order.push('createSession');
				return Promise.resolve({ setCookie: [] });
			}),
		};
		Object.assign(service as unknown as { authGateway: unknown }, { authGateway: gateway });

		await service.claim(raw, { username: 'sari_uat', password: 'sari123456', phone: '+6281234500999' }, new Headers());

		expect(invitations.markStatus).toHaveBeenCalledTimes(1);
		const [id, status, claimedAt] = (invitations.markStatus as ReturnType<typeof mock>).mock.calls[0]!;
		expect(id).toBe('inv-1');
		expect(status).toBe('accepted');
		expect(claimedAt).toBeInstanceOf(Date);
		expect(order).toEqual(['attachMembership', 'markStatus', 'createSession']);
	});

	test('a failed membership attach leaves the invitation pending (retryable)', async () => {
		const raw = 'raw-claim-token';
		const { service, invitations, users } = makeService({ user: makeUser() });
		Object.assign(invitations, {
			findByTokenHash: mock(() => Promise.resolve(makeInvitation({ tokenHash: hashToken(raw) }))),
		});
		Object.assign(users, {
			isUsernameAvailable: mock(() => Promise.resolve(true)),
			isPhoneAvailable: mock(() => Promise.resolve(true)),
			setClaimed: mock(() => Promise.resolve()),
		});
		Object.assign(service as unknown as { authGateway: unknown }, {
			authGateway: {
				claimCredentials: mock(() => Promise.resolve()),
				attachMembership: mock(() => Promise.reject(new Error('attach failed'))),
				createSession: mock(() => Promise.resolve({ setCookie: [] })),
			},
		});

		await expect(
			service.claim(raw, { username: 'sari_uat', password: 'sari123456', phone: '+6281234500999' }, new Headers()),
		).rejects.toThrow('attach failed');
		expect(invitations.markStatus).not.toHaveBeenCalled();
	});
});
