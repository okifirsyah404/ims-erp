/**
 * Seam between the investor-portal guard and the investor module (ERP-0254,
 * IV-9).
 *
 * @remarks
 * Like {@link import('./employee-portal-resolver')}, the guard never touches
 * Drizzle: it resolves this port through {@link INVESTOR_PORTAL_RESOLVER_TOKEN}.
 * The investor module registers the implementation, so the dependency points
 * from authorization to a contract, never to a domain repository.
 */
import type { InjectionToken } from 'tsyringe';

/** The caller's own investor row, as the guard exposes it. */
export type TPortalInvestor = {
	id: string;
	code: string;
	name: string;
	email: string;
	status: 'active' | 'inactive';
};

/** Investor and trusted-device lookups used by the investor-portal guard. */
export interface IInvestorPortalResolver {
	/**
	 * The live investor row linked to a portal login (`investor.investors.user_id`).
	 *
	 * @returns The row whatever its status (the guard refuses `inactive`), or
	 * null when the login is not linked to any investor
	 */
	findByUserId(userId: string): Promise<TPortalInvestor | null>;

	/**
	 * The trusted device of this investor holding the token hash, when it is
	 * live, not revoked and not expired; marks it used (`last_used_at`).
	 *
	 * @param investorId - The investor of the session (a device of another
	 *   investor never matches)
	 * @param tokenHash - SHA-256 (hex) of the raw device token from the cookie
	 */
	touchTrustedDevice(investorId: string, tokenHash: string): Promise<{ id: string } | null>;
}

export const INVESTOR_PORTAL_RESOLVER_TOKEN: InjectionToken<IInvestorPortalResolver> = Symbol(
	'INVESTOR_PORTAL_RESOLVER',
);
