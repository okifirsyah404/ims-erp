/**
 * ERP-0254 part B1: investor portal invitations (G19) and investor notices.
 *
 * The user module's `InvitationService` with mocks (no database, Better Auth,
 * mailer or queue), the investor claim facade, `InvestorInvitationService`
 * and `InvestorNotificationService`.
 */
import { describe, expect, mock, test } from 'bun:test';

mock.module('@providers/better-auth/auth', () => ({
	auth: {
		get $context() {
			throw new Error('no db in unit tests');
		},
	},
}));

import type { TUserInvitationSelect, TUserSelect } from '../../drizzle/schemas/auth.schema';
import type { TInvestorSelect } from '../../drizzle/schemas/investor.schema';
import type { AuditService } from '../../src/app/audit/services/audit.service';
import type { ExportedNotificationService } from '../../src/app/notification/services/exported-notification.service';
import { invitationClaimUrl } from '../../src/app/user/adapters/invitation-link';
import { claimInvestorInvitationSchema, claimInvitationSchema } from '../../src/app/user/contracts/invitation.contract';
import type { IInvitationMailer } from '../../src/app/user/contracts/invitation-mailer.gateway.interface';
import type { IInvitationRepository } from '../../src/app/user/contracts/invitation.repository.interface';
import type { IUserManagementAuthGateway } from '../../src/app/user/contracts/user-management-auth.gateway.interface';
import type { IUserManagementRepository } from '../../src/app/user/contracts/user-management.repository.interface';
import { InvitationPendingExistsError } from '../../src/app/user/errors/invitation.errors';
import { InvitationService, type TActor } from '../../src/app/user/services/invitation.service';
import { hashToken } from '../../src/app/user/utils/token';
import { ExportedInvestorAccountService } from '../../src/app/investor/services/exported-investor-account.service';
import { InvestorInvitationService } from '../../src/app/investor/services/investor-invitation.service';
import { InvestorNotificationService } from '../../src/app/investor/services/investor-notification.service';
import type { TInstallmentRow } from '../../src/app/investor/contracts/investor.repository.interface';

const ACTOR: TActor = { userId: 'user-aqim', email: 'aqim@example.com', ip: null, userAgent: 'bun-test' };

const invitation = (overrides: Partial<TUserInvitationSelect> = {}): TUserInvitationSelect => ({
	id: 'inv-1',
	type: 'investor',
	email: 'budi@example.com',
	name: 'Budi',
	organizationId: null,
	orgRole: null,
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
});

const user = (overrides: Partial<TUserSelect> = {}): TUserSelect =>
	({
		id: 'user-budi',
		name: 'Budi',
		email: 'budi@example.com',
		emailVerified: false,
		image: 'avatar.webp',
		role: 'user',
		status: 'pending',
		deletedAt: null,
		...overrides,
	}) as TUserSelect;

function makeService(options: { pending?: TUserInvitationSelect | null; existing?: TUserSelect | null; claimable?: TUserInvitationSelect } = {}) {
	const invitations = {
		findById: mock(async () => options.pending ?? null),
		findPendingByEmail: mock(async () => options.pending ?? null),
		findByTokenHash: mock(async () => options.claimable ?? null),
		paginate: mock(async () => ({ meta: { page: 1, limit: 50, total: 0, totalPages: 0 }, data: [] })),
		create: mock(async (input: Partial<TUserInvitationSelect>) => invitation({ ...input, id: 'inv-new' })),
		updateToken: mock(async () => {}),
		markStatus: mock(async () => {}),
		delete: mock(async () => {}),
		setDeliveryFailed: mock(async () => {}),
	};
	const users = {
		findById: mock(async () => user()),
		findByEmail: mock(async () => user()),
		findAnyByEmail: mock(async () => options.existing ?? null),
		createPendingUser: mock(async () => ({ id: 'user-new' })),
		renamePendingUser: mock(async () => {}),
		restore: mock(async () => {}),
		isUsernameAvailable: mock(async () => true),
		isPhoneAvailable: mock(async () => true),
		setClaimed: mock(async () => {}),
	};
	const gateway = {
		claimCredentials: mock(async () => {}),
		grantAppRole: mock(async () => {}),
		attachMembership: mock(async () => 'Org'),
		// The web-admin login gate refuses a portal-only user: the claim still succeeds.
		createSession: mock(async () => {
			throw new Error('WEB_ADMIN_ACCESS_DENIED');
		}),
	};
	const mailer = { sendInvite: mock(async () => {}) };
	const audit = { record: mock(async () => {}) };
	const notifications = { notify: mock(async () => {}) };
	const investorClaim = { prefill: mock(async () => ({ phone: '+6281200000101' })), linkUser: mock(async () => {}) };
	const service = new InvitationService(
		invitations as unknown as IInvitationRepository,
		users as unknown as IUserManagementRepository,
		gateway as unknown as IUserManagementAuthGateway,
		mailer as unknown as IInvitationMailer,
		{ resolveIdBySlug: async () => null, resolveSoleOrganizationId: async () => 'org-1' },
		audit as unknown as AuditService,
		notifications as unknown as ExportedNotificationService,
		undefined,
		investorClaim,
	);
	return { service, invitations, users, gateway, mailer, investorClaim, notifications };
}

describe('investor invitation link (G19)', () => {
	test('an investor invitation opens the investor portal; a staff invitation the admin web app', () => {
		const config = { url: 'http://api.local', webUrl: 'https://admin.example/', investorWebUrl: 'https://investor.example' };
		expect(invitationClaimUrl('investor', 'tok', config)).toBe('https://investor.example/invite/tok');
		expect(invitationClaimUrl('org', 'tok', config)).toBe('https://admin.example/invite/tok');
		expect(invitationClaimUrl('app', 'tok', { url: 'http://api.local' })).toBe('http://api.local/invite/tok');
	});
});

describe('InvitationService — type investor', () => {
	test('inviteInvestor pre-creates the user and an investor invitation without organization; the mailer gets type investor', async () => {
		const { service, invitations, users, mailer } = makeService();
		const result = await service.inviteInvestor({ email: 'Budi@Example.com', name: 'Budi' }, ACTOR);
		expect(users.createPendingUser).toHaveBeenCalledWith({ name: 'Budi', email: 'budi@example.com' });
		expect(invitations.create).toHaveBeenCalledWith(
			expect.objectContaining({ type: 'investor', email: 'budi@example.com', organizationId: null, orgRole: null }),
		);
		expect(result.overwritten).toBe(false);
		expect(mailer.sendInvite).toHaveBeenCalledWith(expect.objectContaining({ type: 'investor', to: 'budi@example.com' }));
	});

	test('a pending investor invitation is renewed; a pending staff invitation or an active account is refused', async () => {
		const renewed = makeService({ pending: invitation() });
		const result = await renewed.service.inviteInvestor({ email: 'budi@example.com', name: 'Budi' }, ACTOR);
		expect(result.overwritten).toBe(true);
		expect(renewed.invitations.updateToken).toHaveBeenCalledWith('inv-1', expect.objectContaining({ type: 'investor', organizationId: null }));

		const staff = makeService({ pending: invitation({ type: 'org', organizationId: 'org-1' }) });
		await expect(staff.service.inviteInvestor({ email: 'budi@example.com', name: 'Budi' }, ACTOR)).rejects.toBeInstanceOf(
			InvitationPendingExistsError,
		);

		const active = makeService({ existing: user({ status: 'active' }) });
		await expect(active.service.inviteInvestor({ email: 'budi@example.com', name: 'Budi' }, ACTOR)).rejects.toBeInstanceOf(
			InvitationPendingExistsError,
		);
	});

	test('a staff invite never takes over a pending investor invitation', async () => {
		const { service } = makeService({ pending: invitation() });
		await expect(
			service.invite({ email: 'budi@example.com', name: 'Budi', organizationId: 'org-1', organizationRoles: [] } as never, ACTOR),
		).rejects.toBeInstanceOf(InvitationPendingExistsError);
	});

	test('claiming adds the app role investor, links the investor and skips the organization and personal data', async () => {
		const raw = 'raw-investor-token';
		const { service, gateway, investorClaim, invitations, notifications } = makeService({
			claimable: invitation({ tokenHash: hashToken(raw) }),
		});
		const result = await service.claim(raw, { username: 'budi_investor', password: 'investor123456', phone: '+6281200000101' }, new Headers());
		expect(gateway.claimCredentials).toHaveBeenCalledWith({ userId: 'user-budi', username: 'budi_investor', password: 'investor123456' });
		expect(gateway.grantAppRole).toHaveBeenCalledWith('user-budi', 'investor');
		expect(investorClaim.linkUser).toHaveBeenCalledWith('budi@example.com', 'user-budi');
		expect(gateway.attachMembership).not.toHaveBeenCalled();
		expect(notifications.notify).not.toHaveBeenCalled();
		expect(invitations.markStatus).toHaveBeenCalledWith('inv-1', 'accepted', expect.any(Date));
		expect(result).toEqual({ userId: 'user-budi', setCookie: null, organizationName: null, investor: true });
	});

	test('the resolve endpoint prefills the investor phone; the investor claim form has no personal data', async () => {
		const { service } = makeService();
		const target = {
			invitation: { id: 'inv-1', type: 'investor' as const, organizationId: null, organizationRole: null },
			user: { id: 'user-budi', name: 'Budi', email: 'budi@example.com', status: 'pending' },
		};
		expect(await service.claimPrefill(target)).toEqual({ phone: '+6281200000101' });
		expect(await service.claimPrefill({ ...target, invitation: { ...target.invitation, type: 'org' } })).toBeNull();
		const body = { username: 'budi_investor', password: 'investor123456', phone: '+6281200000101' };
		expect(claimInvestorInvitationSchema.safeParse(body).success).toBe(true);
		expect(claimInvitationSchema.safeParse(body).success).toBe(false);
	});
});

describe('ExportedInvestorAccountService (claim port)', () => {
	const investor = { id: 'ivs-1', email: 'budi@example.com', phone: '+62812', userId: null } as TInvestorSelect;

	test('links the claimed login once; an investor linked to another login is left alone', async () => {
		const update = mock(async () => null);
		const facade = new ExportedInvestorAccountService({ findByEmail: async () => investor, update });
		await facade.linkUser('budi@example.com', 'user-budi');
		expect(update).toHaveBeenCalledWith('ivs-1', { userId: 'user-budi' });

		const linked = new ExportedInvestorAccountService({ findByEmail: async () => ({ ...investor, userId: 'other' }), update: mock(async () => null) });
		await linked.linkUser('budi@example.com', 'user-budi');
		expect(await facade.prefill('budi@example.com')).toEqual({ phone: '+62812' });
	});
});

describe('InvestorInvitationService', () => {
	const investor = (overrides: Partial<TInvestorSelect> = {}) =>
		({ id: 'ivs-1', code: 'IVS-00001', name: 'Budi', email: 'budi@example.com', status: 'active', userId: null, ...overrides }) as TInvestorSelect;
	const actor = { userId: 'user-aqim', email: 'aqim@example.com', organizationId: 'org-1' };

	test('sends through the investor invitation; refuses an investor with a login or inactive', async () => {
		const invitations = {
			inviteInvestor: mock(async () => ({ invitation: invitation(), userId: 'user-budi', overwritten: false })),
			investorInvitationOf: mock(async () => invitation()),
			hasPendingInvestorInvitation: mock(async () => true),
			cancel: mock(async () => {}),
		};
		const audit = { record: mock(async () => {}) };
		let row = investor();
		const service = new InvestorInvitationService(invitations, { findById: async () => row }, audit);
		const view = await service.send(actor, 'ivs-1');
		expect(view).toMatchObject({ id: 'inv-1', status: 'pending' });
		expect(invitations.inviteInvestor).toHaveBeenCalledWith({ email: 'budi@example.com', name: 'Budi' }, expect.objectContaining({ userId: 'user-aqim' }));
		expect(await service.portalStatus(row)).toBe('invited');

		await service.cancel(actor, 'ivs-1');
		expect(invitations.cancel).toHaveBeenCalledWith('inv-1', expect.objectContaining({ userId: 'user-aqim' }));

		row = investor({ userId: 'user-budi' });
		await expect(service.send(actor, 'ivs-1')).rejects.toMatchObject({ key: 'investor.invitation.claimed' });
		expect(await service.portalStatus(row)).toBe('active');
		row = investor({ status: 'inactive' });
		await expect(service.send(actor, 'ivs-1')).rejects.toMatchObject({ key: 'investor.state.inactive' });
	});
});

describe('InvestorNotificationService', () => {
	const row = (overrides: Partial<TInstallmentRow>): TInstallmentRow =>
		({
			id: 'ivi-1',
			agreementId: 'iva-1',
			sequence: 1,
			dueDate: '2026-12-15',
			principalAmount: 100,
			returnAmount: 10,
			totalAmount: 110,
			status: 'scheduled',
			reminderSentAt: null,
			investorId: 'ivs-1',
			investorName: 'Budi',
			investorCode: 'IVS-00001',
			agreementCode: 'IVA-2026-00001',
			...overrides,
		}) as TInstallmentRow;

	function make(rows: TInstallmentRow[]) {
		const notify = mock(async () => {});
		const markReminded = mock(async () => {});
		const mail = mock(async () => {});
		const permissions = {
			hasPermission: mock(async (_org: string, roles: readonly string[], request: Record<string, readonly string[]>) =>
				roles.includes('owner') || (roles.includes('finance') && !request.capital_deposit?.includes('verify')),
			),
		};
		const service = new InvestorNotificationService(
			{ notify },
			{
				listMemberRoles: async () => [
					{ organizationId: 'org-1', userId: 'aqim', role: 'member,owner' },
					{ organizationId: 'org-1', userId: 'bella', role: 'member,finance' },
					{ organizationId: 'org-1', userId: 'sales', role: 'member,sales' },
				],
			},
			permissions,
			{ listScheduledBetween: async () => rows, markReminded },
			mail,
		);
		return { service, notify, markReminded, mail };
	}

	test('a portal request notifies the members who decide requests (the owner)', async () => {
		const { service, notify } = make([]);
		await service.requestSubmitted({ name: 'Budi' }, { id: 'ivf-1', code: 'IVF-1', amount: 10_000_000, direction: 'out' } as never);
		expect(notify).toHaveBeenCalledWith(
			expect.objectContaining({
				userIds: ['aqim'],
				templateCode: 'investor.request_submitted',
				variables: expect.objectContaining({ code: 'IVF-1', direction: 'out', investorName: 'Budi' }),
			}),
		);
	});

	test('H-7 is announced once, H-0 again on the due date, to owner and finance', async () => {
		const today = '2026-12-08';
		const startOfToday = new Date('2026-12-08T00:00:00+07:00');
		const { service, notify, markReminded } = make([
			row({ id: 'h7', dueDate: '2026-12-15' }),
			row({ id: 'h7-done', dueDate: '2026-12-14', reminderSentAt: new Date('2026-12-07T01:00:00Z') }),
			row({ id: 'h0', dueDate: today, reminderSentAt: new Date('2026-12-01T01:00:00Z') }),
			row({ id: 'h0-done', dueDate: today, reminderSentAt: new Date(startOfToday.getTime() + 3_600_000) }),
		]);
		expect(await service.remindInstallmentsDue(today)).toBe(2);
		expect(notify).toHaveBeenCalledTimes(2);
		expect(notify).toHaveBeenCalledWith(expect.objectContaining({ userIds: ['aqim', 'bella'], templateCode: 'investor.installment_due' }));
		expect(markReminded).toHaveBeenCalledWith(['h7', 'h0'], expect.any(Date));
	});

	test('a decision email goes to the investor; a mail failure never throws', async () => {
		const { service, mail } = make([]);
		await service.fundDecision({ name: 'Budi', email: 'budi@example.com' }, { code: 'IVF-1', amount: 10_000_000, effectiveDate: '2026-11-21' }, 'received');
		expect(mail).toHaveBeenCalledWith(expect.objectContaining({ to: 'budi@example.com', decision: 'received', code: 'IVF-1', date: '2026-11-21' }));
		mail.mockImplementation(async () => {
			throw new Error('smtp down');
		});
		await service.fundDecision({ name: 'Budi', email: 'budi@example.com' }, { code: 'IVF-1', amount: 1, effectiveDate: null }, 'rejected', 'x');
	});
});
