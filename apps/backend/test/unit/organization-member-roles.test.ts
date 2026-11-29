/**
 * P7-4: every organization role write carries the base `member` role, added
 * by the backend whether or not the form sent it, and the roles removed from
 * the catalog are refused.
 *
 * P7-1: a role change and a member removal are audited (`member.roleChanged`
 * with old and new roles, `member.removed`) on the fire-and-forget path: a
 * failed audit write never undoes the membership change (OA5/OA6 revision
 * 2026-11-29).
 */
import { describe, expect, test } from 'bun:test';
import type { IOrganizationAuthGateway } from '../../src/app/organization/contracts/organization-auth.gateway.interface';
import type { IOrganizationRepository } from '../../src/app/organization/contracts/organization.repository.interface';
import { MemberRoleNotAssignableError } from '../../src/app/organization/errors/organization.errors';
import { OrganizationService } from '../../src/app/organization/services/organization.service';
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

function makeService(memberRole = 'member,sales', options: { auditFails?: boolean } = {}) {
	const added: Array<{ roles: string[] }> = [];
	const updated: Array<{ role: string }> = [];
	const removed: string[] = [];
	const audited: TAuditEntry[] = [];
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
		countOwners: async () => 2,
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
	return { service, added, updated, removed, audited };
}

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
