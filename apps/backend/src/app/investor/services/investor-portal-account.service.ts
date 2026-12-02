import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { ExportedUserService } from '@app/user/services/exported-user.service';
import type { IInvestorPortalResolver, TPortalInvestor } from '@authorization/investor-portal-resolver';
import { inject, injectable } from 'tsyringe';
import { INVESTOR_REPOSITORY_TOKEN } from '../constants/di';
import type { IInvestorRepository } from '../contracts/investor.repository.interface';
import type { TPortalAccount } from '../contracts/portal.contract';

/**
 * The caller's own login on the investor portal (ERP-0254, ERP-0256).
 *
 * @remarks
 * - The guard's {@link IInvestorPortalResolver}: the investor row of a login.
 * - The profile page's account block: name, username, email and photo of the
 *   `auth.users` row, read through the user module's exported contract (never
 *   its repository). Only the photo is editable here; the investor's contact
 *   data is owned by the owner in web-admin, and `/users/me` stays a web-admin
 *   surface (its session guard refuses investor-only logins).
 */
@injectable()
export class InvestorPortalAccountService implements IInvestorPortalResolver {
	constructor(
		@inject(INVESTOR_REPOSITORY_TOKEN) private readonly investors: Pick<IInvestorRepository, 'findByUserId'>,
		@inject(EXPORTED_USER_SERVICE_TOKEN)
		private readonly users: Pick<ExportedUserService, 'accountDetail' | 'setAvatar' | 'clearAvatar'>,
	) {}

	async findByUserId(userId: string): Promise<TPortalInvestor | null> {
		const row = await this.investors.findByUserId(userId);
		return row ? { id: row.id, code: row.code, name: row.name, email: row.email, status: row.status } : null;
	}

	/** The login behind the session; the guard already proved it exists. */
	async account(userId: string): Promise<TPortalAccount> {
		const user = await this.users.accountDetail(userId);
		return {
			name: user?.name ?? '',
			username: user?.displayUsername ?? user?.username ?? null,
			email: user?.email ?? '',
			emailVerified: user?.emailVerified ?? false,
			image: user?.image ?? null,
		};
	}

	/**
	 * Stores a new profile photo (re-encoded to WebP by the user module).
	 *
	 * @throws UnsupportedImageError When the bytes cannot be decoded
	 */
	async setPhoto(userId: string, bytes: Uint8Array): Promise<TPortalAccount> {
		await this.users.setAvatar(userId, bytes);
		return this.account(userId);
	}

	/** Removes the profile photo (the stored object stays, as for every avatar). */
	async clearPhoto(userId: string): Promise<TPortalAccount> {
		await this.users.clearAvatar(userId);
		return this.account(userId);
	}
}
