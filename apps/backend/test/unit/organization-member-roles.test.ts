/**
 * P7-4: every organization role write carries the base `member` role, added
 * by the backend whether or not the form sent it, and the roles removed from
 * the catalog are refused.
 *
 * P7-1: a role change and a member removal are audited (`member.roleChanged`
 * with old and new roles, `member.removed`) on the fire-and-forget path: a
 * failed audit write never undoes the membership change (OA5/OA6 revision
 * 2026-11-29).
 *
 * M12-14 (KF-R2): the HR employee form looks its member up by `?userId=` and
 * sends the full role list back, so an above-tier role survives the save.
 */
import { describe, expect, test } from 'bun:test';
import type { IOrganizationAuthGateway } from '../../src/app/organization/contracts/organization-auth.gateway.interface';
import type {
	IOrganizationRepository,
	TMemberPaginationRequest,
} from '../../src/app/organization/contracts/organization.repository.interface';
import { memberQuerySchema } from '../../src/app/organization/contracts/organization.contract';
import { MemberRoleNotAssignableError } from '../../src/app/organization/errors/organization.errors';
import { OrganizationService } from '../../src/app/organization/services/organization.service';
import { OrganizationMemberRoleAdapter } from '../../src/app/organization/adapters/organization-member-role';
import { OrganizationMemberRoleError } from '../../src/app/user/errors/invitation.errors';
import { AuditService, type TAuditEntry } from '../../src/app/audit/services/audit.service';
import type { IAuditRepository } from '../../src/app/audit/contracts/audit.repository.interface';
import type { TActor } from '../../src/app/user/services/invitation.service';

const OWNER = { callerRoles: ['member', 'owner'], isPlatformAdmin: false };
const ACTOR: TActor = {
	userId: 'actor-1',
	email: 'owner@example.com',
	ip: '10.0.0.1',
	userAgent: 'bun-test',
};

function makeService(memberRole = 'member,sales', options: { auditFails?: boolean; owners?: number } = {}) {
	const added: Array<{ roles: string[] }> = [];
	const updated: Array<{ role: string }> = [];
	const removed: string[] = [];
	const audited: TAuditEntry[] = [];
	const memberQueries: TMemberPaginationRequest[] = [];
	const gateway = {
		addMember: async (input: { userId: string; roles: string[] }) => {
			added.push({ roles: input.roles });
			return { id: `member-${input.userId}` };
		},
		updateMemberRole: async (
			_headers: Headers,
			input: { memberId: string; role: string },
		) => {
			updated.push({ role: input.role });
			return { member: { id: input.memberId, role: input.role } };
		},
		removeMember: async (
			_headers: Headers,
			input: { memberIdOrEmail: string },
		) => {
			removed.push(input.memberIdOrEmail);
		},
	} as unknown as IOrganizationAuthGateway;
	const repository = {
		findById: async () => ({ id: 'org-1', name: 'Entragate', deletedAt: null }),
		findMemberById: async () => ({
			id: 'm-1',
			organizationId: 'org-1',
			userId: 'u-1',
			role: memberRole,
			user: { name: 'Sari', email: 'sari@example.com', image: null },
		}),
		findMemberByUser: async (_organizationId: string, userId: string) =>
			userId === 'u-1'
				? { id: 'm-1', organizationId: 'org-1', userId: 'u-1', role: memberRole }
				: null,
		countOwners: async () => options.owners ?? 2,
		paginateMembers: async (_organizationId: string, request: TMemberPaginationRequest) => {
			memberQueries.push(request);
			return { data: [], total: 0, page: request.page, limit: request.limit, totalPages: 0 };
		},
	} as unknown as IOrganizationRepository;
	// The real AuditService over a stub repository: proves the swallow
	// policy end to end rather than trusting a mock that never throws.
	const auditRepository = {
		insert: async (entry: TAuditEntry) => {
			if (options.auditFails) throw new Error('audit store down');
			audited.push(entry);
		},
	} as unknown as IAuditRepository;
	const service = new OrganizationService(
		repository,
		gateway,
		{} as never,
		{ findActiveByEmail: async () => null } as never,
		{} as never,
		{ notify: async () => {} } as never,
		new AuditService(auditRepository),
	);
	return { service, added, updated, removed, audited, memberQueries };
}

describe('member lookup by user (M12-14, KF-R2)', () => {
	test('the member query accepts an optional userId', () => {
		expect(memberQuerySchema.parse({ userId: 'u-1' })).toMatchObject({
			page: 1,
			limit: 20,
			userId: 'u-1',
		});
		expect(memberQuerySchema.parse({}).userId).toBeUndefined();
	});

	test('an empty userId is rejected', () => {
		expect(memberQuerySchema.safeParse({ userId: '' }).success).toBe(false);
	});

	test('listMembers forwards the userId filter to the repository', async () => {
		const { service, memberQueries } = makeService();
		await service.listMembers('org-1', { page: 1, limit: 1, userId: 'u-1' });
		expect(memberQueries).toEqual([{ page: 1, limit: 1, userId: 'u-1' }]);
	});

	test('the employee form saving the full list keeps a role above the HR tier', async () => {
		// The HR form now sends every current role back (the dialog starts from
		// the full list): an existing above-tier grant must survive the save.
		const { service, updated } = makeService('member,hr,sales');
		await service.updateMemberRole(
			new Headers(),
			'org-1',
			'm-1',
			{ roles: ['hr', 'sales', 'warehouse'] } as never,
			{ callerRoles: ['member', 'hr'], isPlatformAdmin: false },
			ACTOR,
		);
		expect(updated[0]?.role).toBe('member,hr,sales,warehouse');
	});
});

describe('base member role on every role write (P7-4)', () => {
	test('adding a member stores member plus the picked roles', async () => {
		const { service, added } = makeService();
		await service.addMember(
			new Headers(),
			'org-1',
			{ userId: 'u-1', roles: ['sales', 'warehouse'] } as never,
			OWNER,
		);
		expect(added[0]?.roles).toEqual(['member', 'sales', 'warehouse']);
	});

	test('changing roles without member still keeps member', async () => {
		const { service, updated } = makeService('member,sales');
		const result = await service.updateMemberRole(
			new Headers(),
			'org-1',
			'm-1',
			{ roles: ['finance'] } as never,
			OWNER,
			ACTOR,
		);
		expect(updated[0]?.role).toBe('member,finance');
		expect(result.role).toBe('member,finance');
	});

	test('sending member explicitly is accepted and not duplicated', async () => {
		const { service, updated } = makeService();
		await service.updateMemberRole(
			new Headers(),
			'org-1',
			'm-1',
			{ roles: ['member', 'sales', 'member'] } as never,
			OWNER,
			ACTOR,
		);
		expect(updated[0]?.role).toBe('member,sales');
	});

	test('a removed role is refused even when the member still holds it', async () => {
		const { service, updated, audited } = makeService('member,admin');
		await expect(
			service.updateMemberRole(
				new Headers(),
				'org-1',
				'm-1',
				{ roles: ['admin', 'sales'] } as never,
				OWNER,
				ACTOR,
			),
		).rejects.toBeInstanceOf(MemberRoleNotAssignableError);
		expect(updated).toHaveLength(0);
		// A refused change leaves no audit row.
		expect(audited).toHaveLength(0);
	});
});

describe('member audit (P7-1)', () => {
	test('a role change writes member.roleChanged with old and new roles', async () => {
		const { service, audited } = makeService('member,sales');
		const result = await service.updateMemberRole(
			new Headers(),
			'org-1',
			'm-1',
			{ roles: ['finance'] } as never,
			OWNER,
			ACTOR,
		);

		expect(result.previousRole).toBe('member,sales');
		expect(audited).toHaveLength(1);
		expect(audited[0]).toMatchObject({
			actorUserId: 'actor-1',
			actorEmail: 'owner@example.com',
			action: 'member.roleChanged',
			targetType: 'member',
			targetId: 'm-1',
			organizationId: 'org-1',
			meta: {
				source: 'organization',
				userId: 'u-1',
				email: 'sari@example.com',
				oldRoles: ['member', 'sales'],
				newRoles: ['member', 'finance'],
			},
			request: { ip: '10.0.0.1', userAgent: 'bun-test' },
		});
	});

	test('removing a member writes member.removed after the gateway call', async () => {
		const { service, removed, audited } = makeService('member,sales');
		await service.removeMember(new Headers(), 'org-1', 'm-1', ACTOR);

		expect(removed).toEqual(['sari@example.com']);
		expect(audited).toHaveLength(1);
		expect(audited[0]).toMatchObject({
			action: 'member.removed',
			targetType: 'member',
			targetId: 'm-1',
			organizationId: 'org-1',
			meta: {
				source: 'organization',
				userId: 'u-1',
				email: 'sari@example.com',
				roles: ['member', 'sales'],
			},
		});
	});

	test('a failed audit write never undoes the role change (fire-and-forget)', async () => {
		const { service, updated } = makeService('member,sales', { auditFails: true });
		const result = await service.updateMemberRole(
			new Headers(),
			'org-1',
			'm-1',
			{ roles: ['finance'] } as never,
			OWNER,
			ACTOR,
		);
		expect(result.role).toBe('member,finance');
		expect(updated).toHaveLength(1);
	});

	test('a failed audit write never undoes the removal (fire-and-forget)', async () => {
		const { service, removed } = makeService('member,sales', { auditFails: true });
		await expect(
			service.removeMember(new Headers(), 'org-1', 'm-1', ACTOR),
		).resolves.toBeUndefined();
		expect(removed).toHaveLength(1);
	});
});

/**
 * M12-14 UAT step 3: the Users page route (`PATCH /admin/users/:userId/roles`)
 * goes through the organization adapter, so the last-owner guard must reach
 * it as the user module's 409. The dev database has two owners, so this path
 * is proven here instead of by demoting a real account.
 */
describe('last owner on the Users page role route (M12-14)', () => {
	const input = (roles: string[]) => ({
		headers: new Headers(),
		organizationId: 'org-1',
		userId: 'u-1',
		roles,
		callerRoles: OWNER.callerRoles,
		isPlatformAdmin: false,
		actor: ACTOR,
	});

	test('dropping owner from the only owner is refused as 409 before Better Auth is called', async () => {
		const { service, updated, audited } = makeService('member,owner', { owners: 1 });
		const adapter = new OrganizationMemberRoleAdapter(service);
		const error = await adapter.updateRolesByUser(input(['sales'])).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(OrganizationMemberRoleError);
		expect((error as OrganizationMemberRoleError).status).toBe(409);
		expect((error as OrganizationMemberRoleError).key).toBe('organization.lastOwner');
		expect(updated).toHaveLength(0);
		expect(audited).toHaveLength(0);
	});

	test('the only owner keeping owner, or one of two owners stepping down, goes through', async () => {
		const sole = makeService('member,owner', { owners: 1 });
		await new OrganizationMemberRoleAdapter(sole.service).updateRolesByUser(input(['owner', 'sales']));
		expect(sole.updated[0]?.role).toBe('member,owner,sales');

		const two = makeService('member,owner', { owners: 2 });
		await new OrganizationMemberRoleAdapter(two.service).updateRolesByUser(input(['sales']));
		expect(two.updated[0]?.role).toBe('member,sales');
	});

	test('a user who is not a member is a 404, not a server error', async () => {
		const { service } = makeService('member,sales');
		const adapter = new OrganizationMemberRoleAdapter(service);
		const error = await adapter
			.updateRolesByUser({ ...input(['sales']), userId: 'u-unknown' })
			.catch((e: unknown) => e);
		expect((error as OrganizationMemberRoleError).status).toBe(404);
	});
});
