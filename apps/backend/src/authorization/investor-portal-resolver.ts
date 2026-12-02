/**
 * Seam between the investor-portal guard and the investor module (ERP-0254).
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

/** Investor lookup used by the investor-portal guard. */
export interface IInvestorPortalResolver {
	/**
	 * The live investor row linked to a portal login (`investor.investors.user_id`).
	 *
	 * @returns The row whatever its status (the guard refuses `inactive`), or
	 * null when the login is not linked to any investor
	 */
	findByUserId(userId: string): Promise<TPortalInvestor | null>;
}

export const INVESTOR_PORTAL_RESOLVER_TOKEN: InjectionToken<IInvestorPortalResolver> = Symbol(
	'INVESTOR_PORTAL_RESOLVER',
);
