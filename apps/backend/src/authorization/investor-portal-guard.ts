/**
 * Guard of the investor portal (`apps/web-investor`, ERP-0254, ADR-0033,
 * decisions 13-14).
 *
 * @remarks
 * Modelled on `employee-portal-guard.ts`, with its own narrow answer: "is
 * this caller an active investor?" In order:
 *
 * 1. Resolve the Better Auth session. → 401
 * 2. Require the app role `investor` (ADR-0018: an investor-only identity;
 *    `user.role` is comma-joined, read with `hasAppRole`). → 403
 * 3. Require a live `investor.investors` row with `user_id = session user`
 *    and `status = active`. → 403
 * 4. Optional permission of the investor app role (`appRoleGrants`). → 403
 *
 * There is no per-device step: the trusted-device check of IV-9 was dropped
 * by owner decision on 2026-12-02 (ERP-0256); the password is the only factor.
 *
 * The result is exposed as `ctx.investor`; every portal handler scopes its
 * queries to `ctx.investor.id`, so no URL ever carries an investor id.
 */
import Elysia, { type Context } from 'elysia';
import { container } from 'tsyringe';
import { appRoleGrants, type AppRoleName, type ErpPermissionRequest, parseRoleList } from '@ims-erp/common';
import { auth } from '@providers/better-auth/auth';
import { hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { staffAccessDoc } from '@http/openapi';
import { type ApiKey, translateForRequest } from '@providers/i18n/translator';
import {
	INVESTOR_PORTAL_RESOLVER_TOKEN,
	type IInvestorPortalResolver,
	type TPortalInvestor,
} from './investor-portal-resolver';

/** What the guard resolves for a portal handler (`ctx.investor`). */
export type InvestorPortalContext = TPortalInvestor & {
	/** The portal login (`auth.users.id`). */
	userId: string;
	/** The login's email, for the audit trail. */
	userEmail: string;
	/** Raw `user.role` (comma-joined app roles), for per-request permission checks. */
	userRole: string | null;
};

/** Sentinel error mapped to an envelope response by the guard. */
export class InvestorPortalError extends Error {
	constructor(
		readonly status: 401 | 403,
		readonly key: ApiKey,
		message: string,
	) {
		super(message);
		this.name = 'InvestorPortalError';
	}
}

function envelope(status: number, key: string, message: string) {
	return {
		requestId: crypto.randomUUID(),
		status,
		message,
		timestamp: Date.now(),
		data: null,
		errors: [{ field: null, key, message }],
	};
}

/** Options a route passes to the guard. */
export type TInvestorPortalMacroOptions = {
	/** A permission of the investor app role (`appRoleGrants.investor`) the route needs. */
	permission?: ErpPermissionRequest;
};

/** Whether the app roles in `user.role` grant every action of `request` (`appRoleGrants`). */
export function appRolesAllow(userRole: string | null | undefined, request: ErpPermissionRequest): boolean {
	const roles = parseRoleList(userRole).filter((role): role is AppRoleName => role in appRoleGrants);
	return Object.entries(request).every(([resource, actions]) =>
		(actions ?? []).every((action) =>
			roles.some((role) => {
				const granted = (appRoleGrants[role] as Record<string, readonly string[] | undefined>)[resource];
				return granted?.includes(action) ?? false;
			}),
		),
	);
}

/** Session lookup of the guard; a seam so tests never build a Better Auth request. */
export type TInvestorSessionLookup = (headers: Headers) => Promise<{
	user: { id: string; email: string; role?: string | null };
} | null>;

/** Collaborators of the guard; production uses the defaults. */
export type TInvestorPortalGuardDeps = {
	getSession?: TInvestorSessionLookup;
	resolver?: IInvestorPortalResolver;
};

/**
 * Resolves the investor of a request, or throws {@link InvestorPortalError}.
 * Exported for the guard tests; routes use the `investorPortal` macro.
 */
export async function resolveInvestorPortal(
	headers: Headers,
	options: TInvestorPortalMacroOptions,
	deps: Required<Pick<TInvestorPortalGuardDeps, 'getSession' | 'resolver'>>,
): Promise<InvestorPortalContext> {
	const refuse = (status: 401 | 403, key: ApiKey) =>
		new InvestorPortalError(status, key, translateForRequest(key, headers));
	const session = await deps.getSession(headers);
	if (!session) throw refuse(401, 'common.authenticationRequired');
	if (!hasAppRole(session.user.role, 'investor')) throw refuse(403, 'investor.portal.notInvestor');
	const investor = await deps.resolver.findByUserId(session.user.id);
	if (!investor) throw refuse(403, 'investor.portal.notInvestor');
	if (investor.status !== 'active') throw refuse(403, 'investor.portal.inactive');
	if (options.permission && !appRolesAllow(session.user.role, options.permission)) {
		throw refuse(403, 'investor.portal.forbidden');
	}
	return {
		...investor,
		userId: session.user.id,
		userEmail: session.user.email,
		userRole: session.user.role ?? null,
	};
}

/**
 * The `investorPortal` macro. `deps` replaces the Better Auth session lookup
 * and the investor resolver in tests.
 */
export function investorPortalGuard(deps: TInvestorPortalGuardDeps = {}) {
	const resolver = deps.resolver ?? container.resolve<IInvestorPortalResolver>(INVESTOR_PORTAL_RESOLVER_TOKEN);
	const getSession: TInvestorSessionLookup =
		deps.getSession ?? ((headers) => auth.api.getSession({ headers }) as ReturnType<TInvestorSessionLookup>);

	return new Elysia({ name: 'investor-portal-guard' })
		.error({ InvestorPortalError })
		.onError({ as: 'global' }, ({ code, error, set }) => {
			if (code === 'InvestorPortalError') {
				set.status = error.status;
				return envelope(error.status, error.key, error.message);
			}
			return undefined;
		})
		.macro({
			investorPortal: (options: TInvestorPortalMacroOptions = {}) => ({
				// OpenAPI: the session of an investor account; the investor is found by user, no organization header.
				detail: staffAccessDoc({
					// `{ investor_portal: ['read_deposit'] }` is published as `investor_portal:read_deposit`.
					permissions: Object.entries(options.permission ?? {}).flatMap(([resource, actions]) =>
						(actions ?? []).map((action) => `${resource}:${action}`),
					),
					organization: false,
					forbidden:
						'The account is not an investor, its investor record is not active (`investor.portal.inactive`), or its app role lacks the permission this route needs (`investor.portal.forbidden`)',
				}),
				resolve: async (context: Context): Promise<{ investor: InvestorPortalContext }> => ({
					investor: await resolveInvestorPortal(context.request.headers, options, {
						getSession,
						resolver,
					}),
				}),
			}),
		});
}
