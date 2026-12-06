/**
 * Personal API keys on the ERP guard (ADR-0034, BE-5-3).
 *
 * @remarks
 * A staff member's key (Better Auth config `personal`, prefix `epk_`) acts as
 * its creator: the creator's roles are loaded **live** on every request and
 * the key's scope (stored in `auth.apikeys.permissions`) cuts them down.
 * Better Auth only verifies the secret, expiry, `enabled` and the per-key rate
 * limit; the ERP permission check stays in the guard. Keys never create a
 * session (`enableSessionForAPIKeys` stays off).
 */
import { auth } from '@providers/better-auth/auth';
import { loadApiKeyActor } from '@providers/better-auth/options/session.auth';
import { PERSONAL_API_KEY_CONFIG_ID, PERSONAL_API_KEY_PREFIX } from '@providers/better-auth/plugins/api-key.auth';

/** Scope of a key: `resource -> actions`, a subset of the creator's grants. */
export type TApiKeyScope = Record<string, readonly string[]>;

export type TVerifiedPersonalKey = {
	keyId: string;
	userId: string;
	scope: TApiKeyScope;
};

type VerifyResult = {
	valid: boolean;
	error: { code: string } | null;
	key: { id: string; referenceId: string; permissions: unknown } | null;
};

// The api-key plugin's endpoints are not part of the inferred `auth.api`
// type when the plugin is registered through the shared plugin list. Read
// lazily: the guard is imported while `auth` is still being built.
const apiKeyApi = () =>
	auth.api as unknown as {
		verifyApiKey(input: { body: { configId: string; key: string } }): Promise<VerifyResult>;
	};

/** The bearer token of a request when it is a personal key, else `null`. */
export function personalKeyFromHeaders(headers: Headers): string | null {
	const [scheme, token] = (headers.get('authorization') ?? '').split(' ');
	if (scheme?.toLowerCase() !== 'bearer') return null;
	const value = token?.trim();
	return value?.startsWith(PERSONAL_API_KEY_PREFIX) ? value : null;
}

/** Better Auth returns the scope as a JSON string or an object, depending on the adapter. */
export function parseScope(raw: unknown): TApiKeyScope {
	const value = typeof raw === 'string' ? safeJson(raw) : raw;
	if (!value || typeof value !== 'object') return {};
	const scope: Record<string, string[]> = {};
	for (const [resource, actions] of Object.entries(value as Record<string, unknown>)) {
		if (Array.isArray(actions)) scope[resource] = actions.filter((action): action is string => typeof action === 'string');
	}
	return scope;
}

function safeJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/** Verifies the secret; `invalid` or `rateLimited` when Better Auth refuses it. */
export async function verifyPersonalKey(key: string): Promise<TVerifiedPersonalKey | 'invalid' | 'rateLimited'> {
	const result = await apiKeyApi().verifyApiKey({ body: { configId: PERSONAL_API_KEY_CONFIG_ID, key } }).catch(() => null);
	if (!result?.valid || !result.key) return result?.error?.code === 'RATE_LIMITED' ? 'rateLimited' : 'invalid';
	return { keyId: result.key.id, userId: result.key.referenceId, scope: parseScope(result.key.permissions) };
}

/** Whether the scope covers every action of the requirement. */
export function scopeAllows(scope: TApiKeyScope, resource: string, actions: readonly string[]): boolean {
	const granted = scope[resource];
	return !!granted && actions.every((action) => granted.includes(action));
}

/**
 * The two external calls of the key path, as one replaceable seam: Better Auth
 * verification and the live creator lookup. Unit tests swap them without
 * depending on module-mock order.
 */
export const personalKeyDeps = {
	verify: verifyPersonalKey,
	loadActor: loadApiKeyActor,
};
