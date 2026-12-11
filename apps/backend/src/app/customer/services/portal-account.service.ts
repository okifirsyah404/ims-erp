import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { TAuthUser } from '@app/user/contracts/user-account.gateway.interface';
import type { ExportedUserService } from '@app/user/services/exported-user.service';
import type { ICacheClient } from '@cache/cache.client';
import { appConfig } from '@config/providers/config';
import { CACHE_CLIENT_TOKEN } from '@di/tokens';
import type { PortalRole, TCustomerSelect } from '@drizzle/schemas/customer.schema';
import { inject, injectable } from 'tsyringe';
import {
	COMPANY_REPOSITORY_TOKEN,
	CUSTOMER_PERSON_REPOSITORY_TOKEN,
	CUSTOMER_SERVICE_TOKEN,
	PORTAL_MAILER_TOKEN,
} from '../constants/di';
import type { CustomerService } from './customer.service';
import { effectiveRole } from '../utils/ownership';
import type {
	IPortalMailer,
	TInviteCustomerPortalRequest,
	TPortalAccountView,
	TPortalCustomerIdentity,
	TPortalMemberInvite,
	TPortalSignup,
} from '../contracts/portal-account.contract';
import type { ICompanyRepository, ICustomerPersonRepository } from '../contracts/customer.repository.interface';
import {
	PortalAccountExistsError,
	PortalAccountNotFoundError,
	PortalBusinessSignupError,
	PortalContactUnavailableError,
	PortalCustomerUnavailableError,
	PortalEmailTakenError,
	PortalInvalidCodeError,
	PortalLastOwnerError,
	PortalNoCompanyError,
	PortalNotConfiguredError,
	PortalOwnerOnlyError,
	PortalRemoveSelfError,
} from '../errors/portal-account.errors';

/** The invitation link lives 3 days; a reset link 1 hour (Better Auth's own reset expiry). */
export const PORTAL_INVITE_TTL_SECONDS = 3 * 24 * 60 * 60;
export const PORTAL_RESET_TTL_SECONDS = 60 * 60;
/** A sign-up code lives 10 minutes and allows 5 attempts. */
export const PORTAL_SIGNUP_CODE_TTL_SECONDS = 10 * 60;
export const PORTAL_SIGNUP_MAX_ATTEMPTS = 5;

type TPendingSignup = { userId: string; name: string; phone: string | null; codeHash: string; attempts: number };

const hashCode = (email: string, code: string) => createHash('sha256').update(`${email}:${code}`).digest('hex');

/** A person code for logins created by the portal (`PRT-…`), unique among live codes in practice. */
const portalPersonCode = () => `PRT-${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString('hex').toUpperCase()}`;

const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === '23505';

/**
 * Customer-portal logins (ERP-0022), owned by `customer` since ADR-0024 Q5.
 *
 * Owner decisions 2026-11-14:
 * - **D1** individuals sign up themselves (verified by an emailed code; the
 *   individual customer and an owner login are created on verification);
 *   businesses are invited by staff.
 * - **D2** one login per person (`customer.customers` row) with a role
 *   `owner | approver | finance | viewer`; an owner invites and removes
 *   colleagues of the same company from the portal.
 *
 * ERP-0114: one Better Auth account is exactly one person, created with the
 * person (username + default password, emailed); revoking keeps the account
 * on the row. A company has one owner (`companies.owner_customer_id`) and N
 * staff; the role a login really has is derived from that column.
 *
 * The login state lives on the person (`user_id`, `portal_role`,
 * `portal_status`); users and credentials are created through
 * `ExportedUserService`. A portal user is never an organization member, so it
 * never passes the `erp` guard and the web admin refuses its sessions; a staff
 * email is refused.
 */
@injectable()
export class PortalAccountService {
	constructor(
		@inject(CUSTOMER_PERSON_REPOSITORY_TOKEN) private readonly people: ICustomerPersonRepository,
		@inject(COMPANY_REPOSITORY_TOKEN) private readonly companies: ICompanyRepository,
		@inject(EXPORTED_USER_SERVICE_TOKEN)
		private readonly users: Pick<
			ExportedUserService,
			| 'findByEmail'
			| 'findById'
			| 'createPortalLogin'
			| 'isStaff'
			| 'setPassword'
			| 'markEmailVerified'
			| 'hasPassword'
			| 'issuePasswordToken'
			| 'revokeSessions'
			| 'grantCustomerRole'
		>,
		@inject(PORTAL_MAILER_TOKEN) private readonly mailer: IPortalMailer,
		@inject(CUSTOMER_SERVICE_TOKEN)
		private readonly customers: Pick<CustomerService, 'createCustomer' | 'transferOwnership'>,
		@inject(CACHE_CLIENT_TOKEN) private readonly cache: Pick<ICacheClient, 'get' | 'set' | 'del'>,
	) {}

	/** Base URL of the customer portal (`WEB_CUSTOMER_PORTAL_URL`); a field so tests can set it. */
	portalUrl: string | null = appConfig.app.portalUrl ?? null;

	/* -------------------------------------------------------------------- *
	 * Staff side (`/admin/customers/portal-accounts`)
	 * -------------------------------------------------------------------- */

	/** Every live portal login of a company (or of one individual customer). */
	async listForScope(scope: { customerId?: string; companyId?: string }): Promise<TPortalAccountView[]> {
		const people = await this.people.listPortalAccounts({
			customerId: scope.customerId ?? '',
			companyId: scope.companyId ?? null,
		});
		return Promise.all(people.map((person) => this.view(person)));
	}

	/** Invites one person; a new contact person is created under the company when no `customerId` is given. */
	async invite(actorUserId: string, body: TInviteCustomerPortalRequest): Promise<TPortalAccountView> {
		const link = this.linkBase();
		let person: TCustomerSelect | null = null;

		if (body.customerId) {
			person = await this.people.findById(body.customerId);
			if (!person || person.status !== 'active') throw new PortalCustomerUnavailableError();
			if (body.companyId && person.companyId !== body.companyId) throw new PortalContactUnavailableError();
			if (person.userId && person.portalStatus === 'active') throw new PortalAccountExistsError();
		} else {
			await this.assertActiveCompany(body.companyId);
		}

		return this.grantLogin(
			{ person, companyId: body.companyId ?? person?.companyId ?? null, name: body.name, email: body.email, role: body.role },
			actorUserId,
			link,
		);
	}

	/** Sends a fresh "set your password" link (the old one stays valid until it expires). */
	async resend(id: string): Promise<TPortalAccountView> {
		const link = this.linkBase();
		const person = await this.people.findById(id);
		if (!person?.userId) throw new PortalAccountNotFoundError();
		const user = await this.users.findById(person.userId);
		if (!user) throw new PortalAccountNotFoundError();
		await this.sendInvitation(user, link);
		return this.view(person);
	}

	/** Revokes the login: status revoked, sessions ended. The account stays on the person (ERP-0114). */
	async revoke(id: string): Promise<void> {
		const person = await this.people.revokePortalAccess(id);
		if (!person?.userId) throw new PortalAccountNotFoundError();
		await this.users.revokeSessions(person.userId);
	}

	/* -------------------------------------------------------------------- *
	 * Members, from the portal (D2)
	 * -------------------------------------------------------------------- */

	/** The company's logins, for any member of that company. */
	members(caller: TPortalCustomerIdentity): Promise<TPortalAccountView[]> {
		return this.listForScope({
			customerId: caller.customerId,
			...(caller.companyId ? { companyId: caller.companyId } : {}),
		});
	}

	/** An owner invites a colleague (approver, finance or viewer) of their own company. */
	async inviteMember(caller: TPortalCustomerIdentity, body: TPortalMemberInvite): Promise<TPortalAccountView> {
		if (caller.role !== 'owner') throw new PortalOwnerOnlyError();
		if (!caller.companyId) throw new PortalNoCompanyError();
		const link = this.linkBase();
		return this.grantLogin(
			{ person: null, companyId: caller.companyId, name: body.name ?? body.email.split('@')[0]!, email: body.email, role: body.role },
			caller.userId,
			link,
		);
	}

	/** An owner removes a colleague of the same company (never themselves). */
	async removeMember(caller: TPortalCustomerIdentity, id: string): Promise<void> {
		if (caller.role !== 'owner') throw new PortalOwnerOnlyError();
		if (id === caller.customerId) throw new PortalRemoveSelfError();
		const person = await this.people.findById(id);
		if (!person?.userId || !caller.companyId || person.companyId !== caller.companyId) {
			throw new PortalAccountNotFoundError();
		}
		await this.revoke(id);
	}

	/* -------------------------------------------------------------------- *
	 * Sign-up of individuals (D1)
	 * -------------------------------------------------------------------- */

	/**
	 * Starts an individual sign-up: an unverified user with the chosen
	 * password and a 6-digit code by email. An email that already belongs to
	 * a verified, staff or portal login gets the same answer and no email, so
	 * the form never reveals who has an account.
	 */
	async startSignup(body: TPortalSignup): Promise<{ email: string }> {
		if (body.accountType !== 'individual') throw new PortalBusinessSignupError();
		let user = await this.users.findByEmail(body.email);
		if (user && (user.emailVerified || (await this.users.isStaff(user.id)) || (await this.people.findByUserId(user.id)))) {
			return { email: body.email };
		}
		user ??= await this.users.createPortalLogin({ name: body.name, email: body.email, emailVerified: false });
		await this.users.setPassword(user.id, body.password);
		await this.sendSignupCode(body.email, { userId: user.id, name: body.name, phone: body.phone });
		return { email: body.email };
	}

	/** A new code for a pending sign-up; silent when there is none. */
	async resendSignupCode(email: string): Promise<void> {
		const pending = await this.cache.get<TPendingSignup>(this.signupKey(email));
		if (pending) await this.sendSignupCode(email, pending);
	}

	/**
	 * Checks the code; on success marks the email verified and creates the
	 * individual customer with an owner login.
	 */
	async verifySignup(email: string, code: string): Promise<TPortalCustomerIdentity> {
		const key = this.signupKey(email);
		const pending = await this.cache.get<TPendingSignup>(key);
		if (!pending) throw new PortalInvalidCodeError();
		const expected = Buffer.from(pending.codeHash);
		const given = Buffer.from(hashCode(email, code.trim()));
		if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
			const attempts = pending.attempts + 1;
			if (attempts >= PORTAL_SIGNUP_MAX_ATTEMPTS) await this.cache.del(key);
			else await this.cache.set<TPendingSignup>(key, { ...pending, attempts }, PORTAL_SIGNUP_CODE_TTL_SECONDS);
			throw new PortalInvalidCodeError();
		}
		await this.users.markEmailVerified(pending.userId);
		const person = await this.people.create({
			code: portalPersonCode(),
			name: pending.name,
			phone: pending.phone,
			customerType: 'individual',
			status: 'active',
			userId: pending.userId,
			portalRole: 'owner',
			portalStatus: 'active',
			portalInvitedBy: null,
			createdBy: pending.userId,
		});
		await this.users.grantCustomerRole(pending.userId);
		await this.cache.del(key);
		const resolved = await this.resolveCustomer(person.userId ?? pending.userId);
		if (!resolved) throw new PortalInvalidCodeError();
		return resolved;
	}

	/* -------------------------------------------------------------------- *
	 * Deleting one's own login (ERP-0106)
	 * -------------------------------------------------------------------- */

	/**
	 * The person deletes their own login (branch owner decision 2026-11-20):
	 * the login is revoked like a staff revoke (`user_id` freed, sessions
	 * ended); the person, the company, documents and history stay. The only
	 * active owner of a company account cannot leave it ownerless; an
	 * individual customer is their own account and may.
	 * @throws {PortalLastOwnerError}
	 */
	async closeOwnLogin(caller: TPortalCustomerIdentity): Promise<void> {
		// One owner per company (ERP-0114): staff must move ownership first.
		if (caller.role === 'owner' && caller.companyId) throw new PortalLastOwnerError();
		await this.revoke(caller.customerId);
	}

	/* -------------------------------------------------------------------- *
	 * Contract for the portal guard and sign-in
	 * -------------------------------------------------------------------- */

	/** The person and company behind an active portal login, or `null`. */
	async resolveCustomer(userId: string): Promise<TPortalCustomerIdentity | null> {
		const person = await this.people.findByUserId(userId);
		if (!person || person.portalStatus !== 'active' || !person.portalRole) return null;
		const user = await this.users.findById(userId);
		if (!user) return null;
		const company = person.companyId ? await this.companies.findById(person.companyId) : null;
		return {
			userId,
			customerId: person.id,
			companyId: person.companyId,
			role: effectiveRole(person, company),
			user: { id: user.id, name: user.name, email: user.email },
		};
	}

	/**
	 * Stamps the sign-in. The first sign-in also verifies the email: the
	 * customer received the credentials there (ERP-0114), and a verified email
	 * can no longer be changed by staff.
	 */
	async recordLogin(customerId: string): Promise<void> {
		await this.people.touchPortalLogin(customerId);
		const person = await this.people.findById(customerId);
		if (!person?.userId) return;
		const user = await this.users.findById(person.userId);
		if (user && !user.emailVerified) await this.users.markEmailVerified(user.id);
	}

	/** A password change ends the default-password state (ERP-0114). */
	async passwordChanged(customerId: string): Promise<void> {
		await this.people.clearPasswordChangeRequired(customerId);
	}

	/**
	 * Portal "forgot password": emails a reset link only to an active portal
	 * login. Answers the same way whether or not the email exists.
	 */
	async requestPasswordReset(email: string): Promise<void> {
		const link = this.linkBase();
		const user = await this.users.findByEmail(email.trim().toLowerCase());
		if (!user) return;
		const person = await this.people.findByUserId(user.id);
		if (!person || person.portalStatus !== 'active') return;
		const token = await this.users.issuePasswordToken(user.id, PORTAL_RESET_TTL_SECONDS);
		await this.mailer.sendPasswordReset({ to: user.email, name: user.name, url: `${link}?token=${encodeURIComponent(token)}` });
	}

	/* -------------------------------------------------------------------- */

	private async assertActiveCompany(companyId: string | undefined): Promise<void> {
		const company = companyId ? await this.companies.findById(companyId) : null;
		if (!company || company.status !== 'active') throw new PortalCustomerUnavailableError();
	}

	/**
	 * Gives a person a login. An existing person keeps their own account
	 * (one account, one customer): it is reactivated and a password link is
	 * emailed. Without a person, a new contact is created through the same
	 * path as a staff create: a new account with a username and the default
	 * password, emailed as credentials (ERP-0114). Role `owner` moves the
	 * company's ownership to the person.
	 */
	private async grantLogin(
		input: { person: TCustomerSelect | null; companyId: string | null; name: string; email: string; role: PortalRole },
		actorUserId: string,
		link: string,
	): Promise<TPortalAccountView> {
		const owner = input.role === 'owner';
		try {
			if (!input.person) {
				const existing = await this.users.findByEmail(input.email);
				if (existing) throw new PortalEmailTakenError();
				const created = await this.customers.createCustomer(
					{
						code: undefined,
						companyId: input.companyId,
						newCompany: null,
						isOwner: owner,
						inviteLater: false,
						name: input.name,
						position: null,
						email: input.email,
						phone: null,
						notes: null,
					},
					actorUserId,
				);
				const granted = owner
					? created
					: await this.people.grantPortalAccess(created.id, {
							userId: created.userId!,
							portalRole: input.role,
							portalInvitedBy: actorUserId,
						});
				if (!granted) throw new PortalAccountNotFoundError();
				return this.view(granted);
			}

			const person = input.person;
			let user = person.userId ? await this.users.findById(person.userId) : null;
			if (!user) {
				// A person written before ERP-0114 without an account.
				const taken = await this.users.findByEmail(input.email);
				if (taken) throw new PortalEmailTakenError();
				user = await this.users.createPortalLogin({ name: input.name, email: input.email, emailVerified: true });
			}
			if (await this.users.isStaff(user.id)) throw new PortalEmailTakenError();
			const granted = await this.people.grantPortalAccess(person.id, {
				userId: user.id,
				portalRole: owner || !person.companyId ? 'owner' : input.role,
				portalInvitedBy: actorUserId,
			});
			if (!granted) throw new PortalAccountNotFoundError();
			if (owner && person.companyId) await this.customers.transferOwnership(person.companyId, person.id);
			await this.users.grantCustomerRole(user.id);
			await this.sendInvitation(user, link);
			return this.view(granted);
		} catch (error) {
			// The partial unique index catches a concurrent invite for the same user.
			if (isUniqueViolation(error)) throw new PortalAccountExistsError();
			throw error;
		}
	}

	private linkBase(): string {
		if (!this.portalUrl) throw new PortalNotConfiguredError();
		return `${this.portalUrl.replace(/\/+$/, '')}/reset-password`;
	}

	private signupKey(email: string): string {
		return `portal:signup:${email.trim().toLowerCase()}`;
	}

	private async sendSignupCode(email: string, pending: Pick<TPendingSignup, 'userId' | 'name' | 'phone'>): Promise<void> {
		const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
		await this.cache.set<TPendingSignup>(this.signupKey(email), { ...pending, codeHash: hashCode(email, code), attempts: 0 }, PORTAL_SIGNUP_CODE_TTL_SECONDS);
		await this.mailer.sendSignupCode({ to: email, name: pending.name, code });
	}

	private async sendInvitation(user: Pick<TAuthUser, 'id' | 'name' | 'email'>, link: string): Promise<void> {
		const token = await this.users.issuePasswordToken(user.id, PORTAL_INVITE_TTL_SECONDS);
		await this.mailer.sendInvitation({ to: user.email, name: user.name, url: `${link}?token=${encodeURIComponent(token)}` });
	}

	private async view(person: TCustomerSelect): Promise<TPortalAccountView> {
		const user = person.userId ? await this.users.findById(person.userId) : null;
		return {
			id: person.id,
			customerId: person.id,
			companyId: person.companyId,
			role: effectiveRole(person, person.companyId ? await this.companies.findById(person.companyId) : null),
			status: (person.portalStatus ?? 'revoked') as TPortalAccountView['status'],
			user: user
				? { id: user.id, name: user.name, email: user.email }
				: { id: person.userId ?? '', name: '', email: '' },
			passwordSet: user ? await this.users.hasPassword(user.id) : false,
			lastLoginAt: person.portalLastLoginAt,
			createdAt: person.createdAt,
		};
	}
}
