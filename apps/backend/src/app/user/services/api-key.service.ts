import { erpRoleGrants, type ErpRoleName } from '@ims-erp/common';
import type { TPaginationResult } from '@ims-erp/common';
import { inject, injectable } from 'tsyringe';
import { API_KEY_GATEWAY_TOKEN, API_KEY_REPOSITORY_TOKEN } from '../constants/di';
import {
	MAX_ACTIVE_PERSONAL_KEYS,
	type IApiKeyGateway,
	type IApiKeyRepository,
	type TApiKeyContext,
	type TApiKeyListQuery,
	type TApiKeyRow,
	type TApiKeyType,
	type TApiKeyView,
	type TCreatePersonalKeyInput,
} from '../contracts/api-key.contract';
import {
	ApiKeyExpiryError,
	ApiKeyLicensingRouteError,
	ApiKeyLimitError,
	ApiKeyNotFoundError,
	ApiKeyRevokedError,
	ApiKeyScopeError,
} from '../errors/api-key.errors';

/** Who is acting: the caller, their organization roles, and whether they hold `integration:manage`. */
export type TApiKeyActor = {
	userId: string;
	/** Comma-separated member roles, as on `auth.members.role`. */
	roles: string;
	canManage: boolean;
};

/** Everything the given roles grant, `resource -> actions` (union across roles). */
export function grantedPermissions(roles: string): Record<string, string[]> {
	const granted: Record<string, Set<string>> = {};
	for (const role of roles.split(',').map((r) => r.trim())) {
		const grants = erpRoleGrants[role as ErpRoleName];
		if (!grants) continue;
		for (const [resource, actions] of Object.entries(grants)) {
			const bucket = (granted[resource] ??= new Set<string>());
			for (const action of actions as readonly string[]) bucket.add(action);
		}
	}
	return Object.fromEntries(
		Object.entries(granted)
			.filter(([, actions]) => actions.size > 0)
			.map(([resource, actions]) => [resource, [...actions].sort()]),
	);
}

/** The default scope: every read action the roles grant. */
export function defaultScope(granted: Record<string, string[]>): Record<string, string[]> {
	return Object.fromEntries(
		Object.entries(granted)
			.map(([resource, actions]) => [resource, actions.filter((action) => action === 'read' || action.startsWith('read_'))] as const)
			.filter(([, actions]) => actions.length > 0),
	);
}

function parseJson(text: string | null): Record<string, unknown> | null {
	if (!text) return null;
	try {
		const value: unknown = JSON.parse(text);
		return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

/** Row → table view. Machine keys have no owner, context or scope. */
export function toView(row: TApiKeyRow): TApiKeyView {
	const type = row.configId as TApiKeyType;
	const metadata = parseJson(row.metadata);
	const personal = type === 'personal';
	return {
		id: row.id,
		type,
		name: row.name,
		start: row.start,
		ownerUserId: personal ? row.referenceId : null,
		ownerName: personal ? row.ownerName : null,
		applicationId: type === 'licensing' && typeof metadata?.applicationId === 'string' ? metadata.applicationId : null,
		context: personal ? ((metadata?.context as TApiKeyContext | undefined) ?? null) : null,
		contextLabel: personal && typeof metadata?.contextLabel === 'string' ? metadata.contextLabel : null,
		scope: personal ? ((parseJson(row.permissions) as Record<string, string[]> | null) ?? {}) : null,
		expiresAt: row.expiresAt,
		lastUsedAt: row.lastRequest,
		enabled: row.enabled !== false,
		createdAt: row.createdAt,
	};
}

/**
 * API keys at `/integrations/api-keys` (ADR-0034, BE-5-3).
 *
 * @remarks
 * - Staff see their own personal keys; `integration:manage` holders see every
 *   key (personal and machine) and may revoke any.
 * - A personal key is always for the caller (no admin creates one for someone
 *   else). Its scope must be a subset of the caller's **current** permissions
 *   (default: all their read permissions); it is never a copy of their roles,
 *   which the guard reads live on every request.
 * - Expiry is null ("Never") or any future moment; at most
 *   {@link MAX_ACTIVE_PERSONAL_KEYS} active personal keys per user.
 */
@injectable()
export class ApiKeyService {
	constructor(
		@inject(API_KEY_REPOSITORY_TOKEN) private readonly repository: IApiKeyRepository,
		@inject(API_KEY_GATEWAY_TOKEN) private readonly gateway: IApiKeyGateway,
	) {}

	async list(actor: TApiKeyActor, query: TApiKeyListQuery): Promise<TPaginationResult<TApiKeyView>> {
		// Without `integration:manage` only your own personal keys exist for you.
		const scoped = actor.canManage ? query : { ...query, type: 'personal' as const, referenceId: actor.userId };
		if (!actor.canManage && query.type && query.type !== 'personal') {
			return { meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 }, data: [] };
		}
		const result = await this.repository.paginate(scoped);
		return { meta: result.meta, data: result.data.map(toView) };
	}

	/** Permissions the caller may put in a scope (for the create dialog). */
	scopeOptions(actor: TApiKeyActor): { granted: Record<string, string[]>; defaultScope: Record<string, string[]> } {
		const granted = grantedPermissions(actor.roles);
		return { granted, defaultScope: defaultScope(granted) };
	}

	async createPersonal(
		actor: TApiKeyActor,
		input: TCreatePersonalKeyInput,
		now = new Date(),
	): Promise<{ apiKey: TApiKeyView; secret: string }> {
		const granted = grantedPermissions(actor.roles);
		const scope = input.scope ?? defaultScope(granted);
		const entries = Object.entries(scope);
		if (entries.length === 0) throw new ApiKeyScopeError();
		for (const [resource, actions] of entries) {
			if (!actions.every((action) => granted[resource]?.includes(action))) throw new ApiKeyScopeError();
		}
		if (input.expiresAt !== null && input.expiresAt <= now.getTime()) throw new ApiKeyExpiryError();
		if ((await this.repository.countActivePersonal(actor.userId, now)) >= MAX_ACTIVE_PERSONAL_KEYS) {
			throw new ApiKeyLimitError();
		}
		const created = await this.gateway.createPersonal({
			userId: actor.userId,
			name: input.name,
			scope: Object.fromEntries(entries.map(([resource, actions]) => [resource, [...new Set(actions)]])),
			metadata: { context: input.context, contextLabel: input.contextLabel ?? null },
			// Better Auth takes seconds; at least one second for a near expiry.
			expiresInSeconds: input.expiresAt === null ? null : Math.max(1, Math.ceil((input.expiresAt - now.getTime()) / 1000)),
		});
		const row = await this.repository.findById(created.id);
		if (!row) throw new ApiKeyNotFoundError();
		return { apiKey: toView(row), secret: created.key };
	}

	/**
	 * Revokes a key: your own personal key, or any personal or website key
	 * with `integration:manage`. Licence keys go through the licensing route.
	 */
	async revoke(actor: TApiKeyActor, id: string): Promise<TApiKeyView> {
		const row = await this.repository.findById(id);
		const own = row?.configId === 'personal' && row.referenceId === actor.userId;
		if (!row || (!own && !actor.canManage)) throw new ApiKeyNotFoundError();
		if (row.configId === 'licensing') throw new ApiKeyLicensingRouteError();
		if (row.enabled === false) throw new ApiKeyRevokedError();
		await this.gateway.disable({
			apiKeyId: row.id,
			configId: row.configId,
			// Better Auth checks a user-owned key against its owner and an
			// organization-owned key against the acting member's `apiKey` grant.
			actorUserId: row.configId === 'personal' ? row.referenceId : actor.userId,
		});
		const updated = await this.repository.findById(id);
		return toView(updated ?? { ...row, enabled: false });
	}
}
