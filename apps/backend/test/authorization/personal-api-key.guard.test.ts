/**
 * BE-5-3 (ADR-0034): personal API keys on the ERP guard.
 *
 * A key acts as its creator with the creator's live roles cut down to the key
 * scope; a demoted, disabled or portal-only creator loses access at once; a
 * route marked `session: 'required'` refuses keys; Better Auth's verdict
 * (invalid, rate limited) maps to 401/429; the audit request context carries
 * the key id. Better Auth and the user lookup are stubbed: no database.
 */
import 'reflect-metadata';
import { beforeEach, describe, expect, mock, test } from 'bun:test';
import Elysia from 'elysia';
import { container } from 'tsyringe';

type Actor = {
	user: { id: string; email: string; name: string; role: string | null };
	memberships: { id: string; organizationId: string; role: string }[];
};

const state: {
	keys: Record<string, { id: string; referenceId: string; permissions: unknown } | 'rateLimited'>;
	actors: Record<string, Actor | null>;
	sessions: number;
} = { keys: {}, actors: {}, sessions: 0 };

mock.module('@providers/better-auth/options/session.auth', () => ({
	isWebAdminSessionAllowed: async () => true,
	sessionAutoActivateOrganizationHook: async () => undefined,
	loadMembershipsForGate: async () => [],
	assertWebAdminAllowed: async () => undefined,
	loadApiKeyActor: async (userId: string) => state.actors[userId] ?? null,
}));
mock.module('@providers/better-auth/auth', () => ({
	auth: {
		api: {
			async getSession() {
				state.sessions += 1;
				return null;
			},
			async verifyApiKey({ body }: { body: { configId: string; key: string } }) {
				expect(body.configId).toBe('personal');
				const key = state.keys[body.key];
				if (key === 'rateLimited') return { valid: false, error: { code: 'RATE_LIMITED' }, key: null };
				if (!key) return { valid: false, error: { code: 'INVALID_API_KEY' }, key: null };
				return { valid: true, error: null, key };
			},
		},
	},
}));

const { PERMISSION_RESOLVER_TOKEN } = await import('../../src/authorization/permission-resolver');
const { StaticPermissionResolver } = await import('../../src/authorization/static-permissions');
container.register(PERMISSION_RESOLVER_TOKEN, { useClass: StaticPermissionResolver });
const { erpGuard } = await import('../../src/authorization/elysia-auth');
const { parseScope, personalKeyDeps } = await import('../../src/authorization/personal-api-key');
// Module mocks may already be installed by another suite in this process, so
// the key path's two external calls are replaced through its seam as well.
personalKeyDeps.verify = async (key: string) => {
	const found = state.keys[key];
	if (found === 'rateLimited') return 'rateLimited';
	if (!found) return 'invalid';
	return { keyId: found.id, userId: found.referenceId, scope: parseScope(found.permissions) };
};
personalKeyDeps.loadActor = (async (userId: string) => state.actors[userId] ?? null) as never;
const { currentApiKeyId, enterRequestContext } = await import('../../src/http/request-context');

const app = new Elysia()
	.onRequest(() => {
		enterRequestContext();
	})
	.use(erpGuard())
	.get('/quotations', ({ erp }) => ({ userId: erp.session.user.id, apiKeyId: erp.apiKeyId ?? null, audit: currentApiKeyId() }), {
		erp: { permission: ['quotation:read'] },
	})
	.post('/quotations', () => ({ ok: true }), { erp: { permission: ['quotation:create'] } })
	.post('/keys', () => ({ ok: true }), { erp: { permission: ['quotation:read'], session: 'required' } });

function call(method: string, path: string, key?: string) {
	return app.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers: key ? { authorization: `Bearer ${key}` } : {},
		}),
	);
}

const SALES: Actor = {
	user: { id: 'u-sales', email: 'sales@test.local', name: 'Sales', role: 'user' },
	memberships: [{ id: 'm-1', organizationId: 'org-1', role: 'member,sales' }],
};

beforeEach(() => {
	state.keys = {
		epk_read: { id: 'key-read', referenceId: 'u-sales', permissions: { quotation: ['read'] } },
		epk_write: { id: 'key-write', referenceId: 'u-sales', permissions: JSON.stringify({ quotation: ['read', 'create'] }) },
		epk_busy: 'rateLimited',
	};
	state.actors = { 'u-sales': SALES };
	state.sessions = 0;
});

describe('personal API key on the erp guard', () => {
	test('acts as the creator; the key id reaches the context and the audit request context', async () => {
		const response = await call('GET', '/quotations', 'epk_read');
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ userId: 'u-sales', apiKeyId: 'key-read', audit: 'key-read' });
	});

	test('the scope cuts the creator\'s roles down (403 outside the scope)', async () => {
		expect((await call('POST', '/quotations', 'epk_read')).status).toBe(403);
		expect((await call('POST', '/quotations', 'epk_write')).status).toBe(200);
	});

	test('a scope never adds a right the creator\'s roles do not grant', async () => {
		state.actors['u-sales'] = { ...SALES, memberships: [{ id: 'm-1', organizationId: 'org-1', role: 'member,hr' }] };
		expect((await call('GET', '/quotations', 'epk_read')).status).toBe(403);
	});

	test('a creator who no longer passes the web-admin gate is refused', async () => {
		state.actors['u-sales'] = null;
		expect((await call('GET', '/quotations', 'epk_read')).status).toBe(403);
	});

	test('session-only routes refuse keys', async () => {
		expect((await call('POST', '/keys', 'epk_read')).status).toBe(403);
	});

	test('invalid, revoked or expired keys are 401; a rate-limited key is 429', async () => {
		expect((await call('GET', '/quotations', 'epk_unknown')).status).toBe(401);
		expect((await call('GET', '/quotations', 'epk_busy')).status).toBe(429);
	});

	test('a request without a key still uses the session path', async () => {
		expect((await call('GET', '/quotations')).status).toBe(401);
	});
});
